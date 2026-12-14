import type { Metadata } from 'next';
import {
  FINAL_STATUS_LABELS,
  NOT_TESTED,
  getCriterionScreen,
  type CriterionScreen,
  type ReviewFormFields,
} from '../../../../../../../server/services/index.ts';
import { Breadcrumb, ButtonLink, DataTable, PageTitle } from '../../../../../../../ui/index.ts';
import { DataStateNotice } from '../../../../../../_components/DataStateNotice.tsx';
import { ErrorSummary } from '../../../../../_components/fields.tsx';
import { CriterionImages } from '../../../../../_components/CriterionImages.tsx';
import {
  imageStateFrom,
  reviewHasErrors,
  reviewStateFrom,
  type FormSearchParams,
  type ImageSearchParams,
} from '../../../../../_components/form-state.ts';
import { loadAudit } from '../../../../../_components/load.ts';
import { Proposal, ReviewForm } from '../../../../../_components/ReviewForm.tsx';
import { SAVED_PARAM } from '../../../../../_lib/form-posts.ts';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string; pageId: string; criterion: string }>;
  searchParams: Promise<
    FormSearchParams & ImageSearchParams & { [SAVED_PARAM]?: string | string[] }
  >;
}

async function load(params: Props['params']) {
  const { id, pageId, criterion } = await params;
  return loadAudit((ctx) => getCriterionScreen(ctx, id, pageId, criterion));
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const loaded = await load(params);
  if (loaded.unavailable !== undefined) return { title: 'Critère' };
  const { criterion, page } = loaded.value;
  const title = `Critère ${criterion.id} – ${page.title}`;
  const query = await searchParams;
  const hasErrors = reviewHasErrors(query) || imageStateFrom(query).errors.length > 0;
  return { title: hasErrors ? `Erreur : ${title}` : title };
}

/** Écran d'un critère : proposition de l'outil, saisie, journal (spec 5.3, §6.3). */
export default async function CriterionReviewScreen({ params, searchParams }: Readonly<Props>) {
  const loaded = await load(params);
  if (loaded.unavailable !== undefined) {
    return (
      <>
        <PageTitle>Critère</PageTitle>
        <DataStateNotice state={loaded.unavailable} />
      </>
    );
  }
  const screen = loaded.value;
  const query = await searchParams;
  const { fields, errors, conflict, rows } = reviewStateFrom(query, screen.form);
  const saved = typeof query[SAVED_PARAM] === 'string' ? query[SAVED_PARAM] : undefined;
  const images = imageStateFrom(query);
  return (
    <>
      <Breadcrumb
        items={[
          { label: 'Audits', href: '/' },
          { label: screen.auditTitle, href: screen.auditHref },
          { label: `Grille : ${screen.page.title}`, href: screen.page.href },
          { label: `Critère ${screen.criterion.id}` },
        ]}
      />
      <PageTitle>Critère {screen.criterion.id}</PageTitle>
      {saved !== undefined && errors.length === 0 && (
        <p role="status">
          {saved === screen.criterion.id
            ? 'Saisie enregistrée.'
            : `Saisie enregistrée. Critère précédent : ${saved}.`}
        </p>
      )}
      {errors.length > 0 && <ErrorSummary errors={errors} />}
      <Criterion screen={screen} />
      {conflict && <StoredVersion stored={screen.form} />}
      {screen.editable ? (
        <ReviewForm screen={screen} fields={fields} rows={rows} errors={errors} />
      ) : (
        <>
          <Proposal screen={screen} />
          <p>Cet audit n’est plus à relire : la saisie est en lecture seule.</p>
          <StoredVersion stored={screen.form} />
        </>
      )}
      {(images.status ?? images.message) !== null && (
        <p role="status">{images.status ?? images.message}</p>
      )}
      <CriterionImages screen={screen} errors={images.errors} caption={images.caption} />
      <Journal screen={screen} />
      <CriterionNavigation screen={screen} />
    </>
  );
}

function Criterion({ screen }: Readonly<{ screen: CriterionScreen }>) {
  const { criterion, page } = screen;
  return (
    <section aria-labelledby="critere">
      <h2 id="critere">
        Thématique {criterion.themeTitle} : critère {criterion.id}
      </h2>
      <p>{criterion.title}</p>
      <p>
        Page : {page.title} ({page.url})
      </p>
      <details>
        <summary>Tests du critère</summary>
        <ul>
          {criterion.tests.map((test) => (
            <li key={test.id}>
              <strong>Test {test.id}</strong> : {test.lines[0]}
              {test.lines.length > 1 && (
                <ul>
                  {test.lines.slice(1).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

/** Saisie enregistrée : à comparer en cas de conflit, ou seule visible en lecture seule. */
function StoredVersion({ stored }: Readonly<{ stored: ReviewFormFields }>) {
  const status = stored.status === NOT_TESTED ? 'NT' : (stored.status as 'C' | 'NC' | 'NA');
  return (
    <section aria-labelledby="version-enregistree">
      <h2 id="version-enregistree">Version enregistrée</h2>
      <dl>
        <dt>Statut</dt>
        <dd>{FINAL_STATUS_LABELS[status]}</dd>
        <dt>Commentaire</dt>
        <dd>{stored.comment === '' ? 'Aucun' : stored.comment}</dd>
        <dt>Non-conformités</dt>
        <dd>
          {stored.nonConformities.length === 0 ? (
            'Aucune'
          ) : (
            <ul>
              {stored.nonConformities.map((nc, index) => (
                // Liste figée, affichée telle quelle : le rang suffit.
                <li key={index}>{nc.description}</li>
              ))}
            </ul>
          )}
        </dd>
      </dl>
    </section>
  );
}

function Journal({ screen }: Readonly<{ screen: CriterionScreen }>) {
  if (screen.decisions.length === 0) {
    return (
      <section aria-labelledby="journal">
        <h2 id="journal">Journal du critère</h2>
        <p>Aucune décision pour ce critère.</p>
      </section>
    );
  }
  return (
    <DataTable
      caption="Journal du critère"
      columns={[
        { key: 'date', header: 'Date' },
        { key: 'from', header: 'Ancien statut' },
        { key: 'to', header: 'Nouveau statut' },
        { key: 'origin', header: 'Origine' },
        { key: 'reason', header: 'Motif' },
      ]}
      rows={screen.decisions.map((decision, index) => ({
        // Journal en ajout seul : le rang dans la liste est stable.
        key: String(index),
        header: decision.dateLabel,
        cells: [decision.fromLabel, decision.toLabel, decision.originLabel, decision.reason ?? ''],
      }))}
    />
  );
}

function CriterionNavigation({ screen }: Readonly<{ screen: CriterionScreen }>) {
  return (
    <nav aria-label="Critères de la page">
      <ul>
        {screen.previousHref !== null && (
          <li>
            <ButtonLink href={screen.previousHref}>Critère précédent</ButtonLink>
          </li>
        )}
        <li>
          <ButtonLink href={screen.page.href}>Retour à la grille de la page</ButtonLink>
        </li>
        {screen.nextHref !== null && (
          <li>
            <ButtonLink href={screen.nextHref}>Critère suivant</ButtonLink>
          </li>
        )}
      </ul>
    </nav>
  );
}
