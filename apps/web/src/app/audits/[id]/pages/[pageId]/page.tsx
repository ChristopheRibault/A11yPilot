import type { Metadata } from 'next';
import type { ServiceContext } from '../../../../../server/context.ts';
import { PROPOSED_STATUSES, PROPOSED_STATUS_LABELS } from '@allytandem/core/store';
import {
  getPageGrid,
  parseGridFilters,
  reviewPaths,
  type FinalFilter,
  type GridTheme,
  type PageGrid,
} from '../../../../../server/services/index.ts';
import {
  Breadcrumb,
  Button,
  ButtonLink,
  Card,
  ColumnList,
  DataTable,
  FinalStatusTag,
  InlineFields,
  Notice,
  PageHeader,
  ProgressBar,
  RowLink,
  SecondaryLine,
  StatusTag,
} from '../../../../../ui/index.ts';
import { loadAudit, loadTitle } from '../../../_components/load.ts';
import { UnavailableScreen } from '../../../_components/UnavailableScreen.tsx';
import { AUDIT_LIST_HREF } from '../../../../../paths.ts';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string; pageId: string }>;
  searchParams: Promise<{ statut?: string | string[]; proposition?: string | string[] }>;
}

const FINAL_FILTER_LABELS: Readonly<Record<FinalFilter, string>> = {
  tous: 'Tous',
  NT: 'Non testés',
  C: 'Conformes',
  NC: 'Non conformes',
  NA: 'Non applicables',
};

/** Lecture de la grille demandée (page et filtres de l'adresse). */
async function gridReader({ params, searchParams }: Props) {
  const { id, pageId } = await params;
  const filters = parseGridFilters(await searchParams);
  return (ctx: ServiceContext) => getPageGrid(ctx, id, pageId, filters);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const read = await gridReader(props);
  return { title: loadTitle((ctx) => `Grille : ${read(ctx).page.title}`, 'Grille') };
}

/** Grille d'une page : 106 critères par thématique, filtres (spec 5.3, §6.2 ; UI.5). */
export default async function PageGridScreen(props: Readonly<Props>) {
  const loaded = loadAudit(await gridReader(props));
  if (loaded.unavailable !== undefined) {
    return <UnavailableScreen title="Grille" state={loaded.unavailable} />;
  }
  const grid = loaded.value;
  const { page, progress } = grid;
  return (
    <>
      <Breadcrumb
        items={[
          { label: 'Audits', href: AUDIT_LIST_HREF },
          { label: grid.auditTitle, href: grid.auditHref },
          { label: `Grille : ${page.title}` },
        ]}
      />
      <PageHeader title={page.heading}>
        <p>
          {page.url}
          {page.typeLabel !== null && ` · ${page.typeLabel}`}
        </p>
        <div>
          <p>{progress.label}</p>
          <ProgressBar value={progress.decided} max={progress.total} />
        </div>
      </PageHeader>
      {!grid.editable && (
        <Notice variant="info">
          <p>Audit terminé : la grille est en lecture seule.</p>
        </Notice>
      )}
      <PageNavigation grid={grid} />
      <Card>
        <Filters grid={grid} />
        <PageEvidence grid={grid} />
      </Card>
      {grid.themes.length === 0 ? (
        <p>Aucun critère ne correspond à ces filtres.</p>
      ) : (
        <>
          <Contents grid={grid} />
          {grid.themes.map((theme) => (
            <ThemeTable key={theme.number} theme={theme} />
          ))}
        </>
      )}
    </>
  );
}

/** Pages auditées voisines (spec UI.5, §5.2) ; rien pour un échantillon d'une page. */
function PageNavigation({ grid }: Readonly<{ grid: PageGrid }>) {
  const { previousPage, nextPage } = grid;
  if (previousPage === null && nextPage === null) return null;
  return (
    <nav aria-label="Pages de l’échantillon">
      <InlineFields>
        {previousPage !== null && (
          <ButtonLink href={previousPage.href}>Page précédente : {previousPage.heading}</ButtonLink>
        )}
        {nextPage !== null && (
          <ButtonLink href={nextPage.href}>Page suivante : {nextPage.heading}</ButtonLink>
        )}
      </InlineFields>
    </nav>
  );
}

/** Preuves de la page (spec 5.4, §4.2) et constats hors grille (§5), sur une ligne. */
function PageEvidence({ grid }: Readonly<{ grid: PageGrid }>) {
  return (
    <section aria-labelledby="preuves-page">
      <p>
        <strong id="preuves-page">Preuves de la page</strong> :{' '}
        <a href={grid.evidence.screenshotHref}>Capture pleine page (PNG)</a> ·{' '}
        <a href={grid.evidence.domHref}>DOM rendu (texte)</a>
        {grid.unmapped !== null && (
          <>
            {' · '}
            <a href={grid.unmapped.href}>{grid.unmapped.label}</a>
          </>
        )}
      </p>
    </section>
  );
}

/** Filtres en GET : l'adresse garde le choix, sans JavaScript. */
function Filters({ grid }: Readonly<{ grid: PageGrid }>) {
  const s = grid.shownCount > 1 ? 's' : '';
  return (
    <form method="get" action={reviewPaths.grid(grid.auditId, grid.page.id)}>
      <fieldset>
        <legend>Filtrer les critères</legend>
        <InlineFields>
          <p className="field">
            <label htmlFor="statut">Statut final</label>
            <select id="statut" name="statut" defaultValue={grid.filters.final}>
              {Object.entries(FINAL_FILTER_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </p>
          <p className="field">
            <label htmlFor="proposition">Proposition de l’outil</label>
            <select id="proposition" name="proposition" defaultValue={grid.filters.proposed}>
              <option value="toutes">Toutes</option>
              {PROPOSED_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {PROPOSED_STATUS_LABELS[status].one}
                </option>
              ))}
            </select>
          </p>
          <Button type="submit">Filtrer</Button>
          {grid.filtered && <ButtonLink href={grid.resetHref}>Tout afficher</ButtonLink>}
        </InlineFields>
        <p role="status">
          {grid.shownCount} critère{s} affiché{s} sur 106
        </p>
      </fieldset>
    </form>
  );
}

/** Sommaire des thématiques affichées, avec leur avancement (spec UI.5, §5.2). */
function Contents({ grid }: Readonly<{ grid: PageGrid }>) {
  return (
    <nav aria-labelledby="sommaire" id="sommaire-thematiques">
      <h2 id="sommaire">Thématiques</h2>
      <ColumnList>
        {grid.themes.map((theme) => (
          <li key={theme.number}>
            <a href={`#${theme.anchor}`}>
              {theme.number}. {theme.title} <SecondaryLine>{theme.progressLabel}</SecondaryLine>
            </a>
          </li>
        ))}
      </ColumnList>
    </nav>
  );
}

/** Colonnes de mêmes largeurs dans les treize tableaux (spec UI.5, §5.2). */
const COLUMNS = [
  { key: 'criterion', header: 'Critère', width: '5.5rem' },
  { key: 'title', header: 'Intitulé', unlabelled: true },
  { key: 'proposed', header: 'Proposition', width: '13rem' },
  { key: 'findings', header: 'Constats', width: '9rem' },
  { key: 'final', header: 'Statut final', width: '10rem' },
];

function ThemeTable({ theme }: Readonly<{ theme: GridTheme }>) {
  const headingId = `${theme.anchor}-titre`;
  return (
    <section id={theme.anchor} aria-labelledby={headingId}>
      <h2 id={headingId}>
        {theme.number}. {theme.title}
      </h2>
      <p>
        <SecondaryLine>{theme.progressLabel}</SecondaryLine>
      </p>
      <DataTable
        caption={`Critères de la thématique ${theme.number} : ${theme.title}`}
        hiddenCaption
        stackOnNarrow="medium"
        columns={COLUMNS}
        rows={theme.rows.map((row) => ({
          key: row.criterion,
          header: row.criterion,
          cells: [
            <RowLink key="title" href={row.href}>
              {row.title}
            </RowLink>,
            <StatusTag key="proposed" status={row.proposedStatus} />,
            row.findingsLabel,
            <FinalCell key="final" row={row} />,
          ],
        }))}
      />
      <p>
        <a href="#sommaire-thematiques">Retour au sommaire</a>
      </p>
    </section>
  );
}

/** Statut final, et les images de l'auditeur dessous s'il y en a. */
function FinalCell({ row }: Readonly<{ row: GridTheme['rows'][number] }>) {
  return (
    <>
      <FinalStatusTag status={row.finalStatus} />
      {row.attachmentLabel !== null && (
        <>
          {' '}
          <SecondaryLine>{row.attachmentLabel}</SecondaryLine>
        </>
      )}
    </>
  );
}
