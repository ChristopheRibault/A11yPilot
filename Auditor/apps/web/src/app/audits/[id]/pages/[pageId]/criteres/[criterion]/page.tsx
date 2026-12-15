import type { Metadata } from 'next';
import { REVIEW_LIMITS } from '@a11y-auditor/core/store';
import {
  getCriterionScreen,
  reviewPaths,
  type CriterionScreen,
} from '../../../../../../../server/services/index.ts';
import {
  Breadcrumb,
  ButtonLink,
  DataTable,
  FinalStatusTag,
  InlineFields,
  Notice,
  PageHeader,
  PageTitle,
  SecondaryLine,
  SplitLayout,
} from '../../../../../../../ui/index.ts';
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
import { Proposal } from '../../../../../_components/Proposal.tsx';
import { ReviewForm } from '../../../../../_components/ReviewForm.tsx';
import { StoredDecision } from '../../../../../_components/StoredDecision.tsx';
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

/** Numéro de critère dans l'adresse (`enregistre=1.1`) : rien d'autre n'est repris dans un lien. */
const CRITERION_ID = /^\d{1,2}\.\d{1,2}$/;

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
  const { fields, errors, conflict, rows, focusRow } = reviewStateFrom(query, screen.form);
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
      <Header screen={screen} />
      <CriterionNavigation screen={screen} label="Critères de la page" />
      {saved !== undefined && errors.length === 0 && <SavedNotice screen={screen} saved={saved} />}
      {errors.length > 0 && <ErrorSummary errors={errors} />}
      {conflict && (
        <StoredDecision id="version-enregistree" title="Version enregistrée" screen={screen} warn />
      )}
      {screen.editable ? (
        <ReviewForm
          screen={screen}
          fields={fields}
          rows={rows}
          errors={errors}
          focusRow={focusRow}
          maxRows={REVIEW_LIMITS.nonConformities}
        />
      ) : (
        <>
          <Notice>
            <p>Audit terminé : la saisie est en lecture seule.</p>
          </Notice>
          <SplitLayout
            start={<Proposal screen={screen} />}
            end={<StoredDecision id="decision" title="Décision de l’auditeur" screen={screen} />}
          />
        </>
      )}
      <CriterionImages
        screen={screen}
        errors={images.errors}
        caption={images.caption}
        notice={imageNotice(images)}
      />
      <Journal screen={screen} />
      <CriterionNavigation screen={screen} label="Critères de la page (bas de page)" />
    </>
  );
}

/** Issue du dernier envoi d'image : réussite ou refus. */
function imageNotice({ status, message }: Readonly<ReturnType<typeof imageStateFrom>>) {
  if (status !== null) return { variant: 'success' as const, text: status };
  if (message !== null) return { variant: 'warning' as const, text: message };
  return null;
}

/** En-tête (spec UI.6, §3.1) : statut final enregistré, intitulé, thématique et page, tests. */
function Header({ screen }: Readonly<{ screen: CriterionScreen }>) {
  const { criterion, page, stored } = screen;
  return (
    <>
      <PageHeader
        title={`Critère ${criterion.id}`}
        actions={
          <p>
            Statut final : <FinalStatusTag status={stored.finalStatus} />
          </p>
        }
        lead={criterion.title}
      >
        <p>
          {criterion.themeNumber}. {criterion.themeTitle} · {page.heading}{' '}
          <SecondaryLine>{page.url}</SecondaryLine>
        </p>
      </PageHeader>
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
    </>
  );
}

/** Saisie enregistrée ; après un passage au suivant, lien vers le critère qu'on vient de quitter. */
function SavedNotice({ screen, saved }: Readonly<{ screen: CriterionScreen; saved: string }>) {
  return (
    <Notice variant="success">
      <p role="status">
        Saisie enregistrée.
        {saved !== screen.criterion.id && CRITERION_ID.test(saved) && (
          <>
            {' '}
            Critère précédent :{' '}
            <a href={reviewPaths.criterion(screen.auditId, screen.page.id, saved)}>{saved}</a>.
          </>
        )}
      </p>
    </Notice>
  );
}

function Journal({ screen }: Readonly<{ screen: CriterionScreen }>) {
  return (
    <section aria-labelledby="journal">
      <h2 id="journal">Journal du critère</h2>
      {screen.decisions.length === 0 ? (
        <p>Aucune décision pour ce critère.</p>
      ) : (
        <DataTable
          caption="Journal du critère"
          hiddenCaption
          stackOnNarrow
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
            cells: [
              decision.fromLabel,
              decision.toLabel,
              decision.originLabel,
              decision.reason ?? '',
            ],
          }))}
        />
      )}
    </section>
  );
}

/** Navigation entre critères, sous l'en-tête et en bas de page : un nom distinct pour chacune. */
function CriterionNavigation({
  screen,
  label,
}: Readonly<{ screen: CriterionScreen; label: string }>) {
  return (
    <nav aria-label={label}>
      <InlineFields>
        {screen.previousHref !== null && (
          <ButtonLink href={screen.previousHref}>Critère précédent</ButtonLink>
        )}
        <ButtonLink href={screen.page.href}>Retour à la grille</ButtonLink>
        {screen.nextHref !== null && (
          <ButtonLink href={screen.nextHref}>Critère suivant</ButtonLink>
        )}
      </InlineFields>
    </nav>
  );
}
