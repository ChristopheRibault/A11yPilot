import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getFlash } from '../../../server/flash.ts';
import {
  AuditNotFoundError,
  getAuditOverview,
  getAuditProgress,
  type AuditOverview,
  type OverviewPage,
  type PlannedPageView,
} from '../../../server/services/index.ts';
import {
  Breadcrumb,
  Button,
  ButtonLink,
  Card,
  CardGrid,
  KeyFigure,
  Notice,
  PageHeader,
  PageTitle,
  ProgressBar,
  SecondaryLine,
  StatusCounts,
  Tag,
} from '../../../ui/index.ts';
import { AuditStatusTag } from '../../_components/AuditStatusTag.tsx';
import { DataStateNotice } from '../../_components/DataStateNotice.tsx';
import { loadAudit } from '../_components/load.ts';
import { postPaths, type ActionNotice } from '../_lib/form-posts.ts';
import { ProgressRegion } from './ProgressRegion.tsx';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string }>;
  /** `message` : jeton du refus d'une action (lancement, arrêt…). */
  searchParams: Promise<{ message?: string | string[] }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const loaded = loadAudit((ctx) => {
    try {
      return getAuditOverview(ctx, id).title;
    } catch (error) {
      // Le titre de la page 404 est donné ici : `notFound()` dans les métadonnées le perdrait.
      if (error instanceof AuditNotFoundError) return 'Audit introuvable';
      throw error;
    }
  });
  return { title: loaded.unavailable === undefined ? loaded.value : 'Audit' };
}

/** Vue d'ensemble d'un audit selon son état (spec 5.1, §6.2 ; 5.2, §6.2 ; UI.4). */
export default async function AuditPage({ params, searchParams }: Readonly<Props>) {
  const { id } = await params;
  const loaded = loadAudit((ctx) => ({
    audit: getAuditOverview(ctx, id),
    progress: getAuditProgress(ctx, id),
  }));
  if (loaded.unavailable !== undefined) {
    return (
      <>
        <PageTitle>Audit</PageTitle>
        <DataStateNotice state={loaded.unavailable} />
      </>
    );
  }
  const { audit, progress } = loaded.value;
  const notice = getFlash<ActionNotice>((await searchParams).message);
  const hasResults = audit.status === 'review' || audit.status === 'done';
  return (
    <>
      <Breadcrumb items={[{ label: 'Audits', href: '/' }, { label: audit.title }]} />
      <PageHeader title={audit.title} actions={headerActions(audit)}>
        <p>
          <span data-testid="audit-status">
            <AuditStatusTag status={audit.status} label={audit.statusLabel} />
          </span>{' '}
          <span>{audit.metaLine}</span>
        </p>
      </PageHeader>
      {notice !== undefined && <ActionRefused notice={notice} />}
      {audit.interruption !== null && (
        <Notice variant="warning">
          <p>{audit.interruption}</p>
        </Notice>
      )}
      {audit.status === 'running' && (
        <Card as="section" labelledBy="avancement">
          <h2 id="avancement">Avancement</h2>
          <ProgressRegion auditId={audit.id} initial={progress} />
          <p>
            <ButtonLink href={`/audits/${audit.id}`}>Actualiser l’avancement</ButtonLink>
          </p>
        </Card>
      )}
      {hasResults ? <Results audit={audit} /> : <PlannedPages pages={audit.plannedPages} />}
      <TechnicalDetails audit={audit} hasResults={hasResults} />
    </>
  );
}

/** Refus d'une action : message, et lien vers l'audit en cours qui bloque un lancement. */
function ActionRefused({ notice }: Readonly<{ notice: ActionNotice }>) {
  return (
    <Notice variant="error">
      <p>
        <strong>Action impossible : </strong>
        {notice.message}
      </p>
      {notice.runningAuditId !== null && (
        <p>
          <ButtonLink href={`/audits/${notice.runningAuditId}`}>Voir l’audit en cours</ButtonLink>
        </p>
      )}
    </Notice>
  );
}

/**
 * Actions de l'état, sur la ligne du titre (spec UI.4, §5.1) : lancer, relancer, arrêter, modifier,
 * supprimer ; terminer, consulter le rapport, reprendre la relecture. Rien → pas de zone d'actions.
 */
function headerActions(audit: AuditOverview): ReactNode {
  const { actions, finish } = audit;
  const done = audit.status === 'done';
  const items = [
    (actions.launch || actions.relaunch) && (
      <form key="launch" method="post" action={postPaths.launch(audit.id)}>
        <Button type="submit" variant="primary">
          {actions.relaunch ? 'Relancer l’audit' : 'Lancer l’audit'}
        </Button>
      </form>
    ),
    actions.cancel && (
      <form key="cancel" method="post" action={postPaths.cancel(audit.id)}>
        <Button type="submit" variant="danger">
          Arrêter l’audit
        </Button>
      </form>
    ),
    actions.edit && (
      <ButtonLink key="edit" href={`/audits/${audit.id}/modifier`}>
        Modifier
      </ButtonLink>
    ),
    actions.delete && (
      <ButtonLink key="delete" href={`/audits/${audit.id}/supprimer`}>
        Supprimer le brouillon
      </ButtonLink>
    ),
    finish?.canFinish === true && (
      <form key="finish" method="post" action={finish.finishHref}>
        <Button type="submit" variant="primary">
          Terminer l’audit
        </Button>
      </form>
    ),
    finish?.showReport === true && (
      <ButtonLink key="report" href={finish.reportHref} variant={done ? 'primary' : 'secondary'}>
        Consulter le rapport
      </ButtonLink>
    ),
    finish?.canReopen === true && (
      <form key="reopen" method="post" action={finish.reopenHref}>
        <Button type="submit">Reprendre la relecture</Button>
      </form>
    ),
  ].filter((item) => item !== false);
  return items.length === 0 ? undefined : <>{items}</>;
}

/** Pages prévues (brouillon, en cours, interrompu) : une carte par page (spec UI.4, §5.2). */
function PlannedPages({ pages }: Readonly<{ pages: PlannedPageView[] }>) {
  return (
    <section aria-labelledby="pages-prevues">
      <h2 id="pages-prevues">Pages prévues</h2>
      <CardGrid as="ul" layout="stack">
        {pages.map((page) => (
          <Card key={page.id} as="li">
            <h3>{page.heading}</h3>
            <PageLine url={page.url} typeLabel={page.typeLabel} />
          </Card>
        ))}
      </CardGrid>
    </section>
  );
}

/** Adresse (en texte, jamais en lien) et type de la page. */
function PageLine({ url, typeLabel }: Readonly<{ url: string; typeLabel: string | null }>) {
  return (
    <p>
      <SecondaryLine>
        {url}
        {typeLabel !== null && ` · ${typeLabel}`}
      </SecondaryLine>
    </p>
  );
}

/** Résultats d'un audit à relire ou terminé (spec 5.1, §6.2 ; UI.4, §5.2). */
function Results({ audit }: Readonly<{ audit: AuditOverview }>) {
  const { finish, progress } = audit;
  return (
    <>
      <CardGrid>
        <Card as="section" labelledBy="avancement">
          <h2 id="avancement">Avancement</h2>
          <div>
            <p>{progress.label}</p>
            <ProgressBar value={progress.decided} max={progress.total} />
          </div>
          {finish?.remainingLabel != null && <p>{finish.remainingLabel}</p>}
        </Card>
        {finish?.finishedLabel != null && (
          <Card as="section" labelledBy="resultat">
            <h2 id="resultat">Résultat</h2>
            {finish.rate?.globalLabel != null && <KeyFigure>{finish.rate.globalLabel}</KeyFigure>}
            {finish.rate?.levelLabel != null && (
              <p>
                <Tag tone="info">{finish.rate.levelLabel}</Tag>
              </p>
            )}
            {finish.rate !== null && <p>{finish.rate.sentence}</p>}
            <p>{finish.finishedLabel}</p>
          </Card>
        )}
        <Card as="section" labelledBy="propositions">
          <h2 id="propositions">Propositions de l’outil</h2>
          <StatusCounts items={audit.proposals} />
        </Card>
      </CardGrid>
      {audit.warnings.length > 0 && (
        <section aria-labelledby="avertissements">
          <Notice variant="warning">
            <h2 id="avertissements">Avertissements de l’échantillon ({audit.warnings.length})</h2>
            <ul>
              {audit.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </Notice>
        </section>
      )}
      <section aria-labelledby="pages">
        <h2 id="pages">Pages de l’échantillon</h2>
        <CardGrid as="ul" layout="stack">
          {audit.pages.map((page) => (
            <PageCard key={page.id} page={page} />
          ))}
        </CardGrid>
      </section>
    </>
  );
}

/** Carte d'une page auditée (propositions, avancement, relecture) ou non auditable (raison). */
function PageCard({ page }: Readonly<{ page: OverviewPage }>) {
  if (!page.auditable) {
    return (
      <Card as="li" tone="warning">
        <h3>{page.heading}</h3>
        <PageLine url={page.url} typeLabel={page.typeLabel} />
        <p>Non auditable : {page.failure}</p>
      </Card>
    );
  }
  const remaining = page.progress.decided < page.progress.total;
  return (
    <Card as="li">
      <h3>{page.heading}</h3>
      <PageLine url={page.url} typeLabel={page.typeLabel} />
      <StatusCounts items={page.proposals} />
      <div>
        <p>{page.progress.label}</p>
        <ProgressBar value={page.progress.decided} max={page.progress.total} />
      </div>
      <p>
        <ButtonLink href={page.reviewHref} variant={remaining ? 'primary' : 'secondary'}>
          Relire la page
        </ButtonLink>
      </p>
    </Card>
  );
}

/** Moteur, IA, dernier lancement : repliés en bas de l'écran (spec UI.4, §5.2). */
function TechnicalDetails({
  audit,
  hasResults,
}: Readonly<{ audit: AuditOverview; hasResults: boolean }>) {
  if (!hasResults && audit.run === null) return null;
  return (
    <details>
      <summary>Détails techniques</summary>
      <dl>
        {hasResults && (
          <>
            <dt>Moteur</dt>
            <dd>{audit.engineLabel}</dd>
            <dt>IA</dt>
            <dd>{audit.aiLabel}</dd>
          </>
        )}
        {audit.run !== null && (
          <>
            <dt>Dernier lancement</dt>
            <dd>{audit.run.startedLabel}</dd>
          </>
        )}
      </dl>
    </details>
  );
}
