import type { Metadata } from 'next';
import { PROPOSED_STATUSES, PROPOSED_STATUS_LABELS } from '@a11y-auditor/core/store';
import {
  getPageGrid,
  parseGridFilters,
  reviewPaths,
  type FinalFilter,
  type GridTheme,
  type PageGrid,
} from '../../../../../server/services/index.ts';
import { Breadcrumb, Button, DataTable, PageTitle, StatusTag } from '../../../../../ui/index.ts';
import { DataStateNotice } from '../../../../_components/DataStateNotice.tsx';
import { loadAudit } from '../../../_components/load.ts';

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

async function load({ params, searchParams }: Props) {
  const { id, pageId } = await params;
  const filters = parseGridFilters(await searchParams);
  return loadAudit((ctx) => getPageGrid(ctx, id, pageId, filters));
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const loaded = await load(props);
  return {
    title: loaded.unavailable === undefined ? `Grille : ${loaded.value.page.title}` : 'Grille',
  };
}

/** Grille d'une page : 106 critères par thématique, filtres (spec 5.3, §6.2). */
export default async function PageGridScreen(props: Readonly<Props>) {
  const loaded = await load(props);
  if (loaded.unavailable !== undefined) {
    return (
      <>
        <PageTitle>Grille</PageTitle>
        <DataStateNotice state={loaded.unavailable} />
      </>
    );
  }
  const grid = loaded.value;
  const s = grid.shownCount > 1 ? 's' : '';
  return (
    <>
      <Breadcrumb
        items={[
          { label: 'Audits', href: '/' },
          { label: grid.auditTitle, href: grid.auditHref },
          { label: `Grille : ${grid.page.title}` },
        ]}
      />
      <PageTitle>Grille : {grid.page.title}</PageTitle>
      <dl>
        <dt>Adresse</dt>
        <dd>{grid.page.url}</dd>
        <dt>Avancement</dt>
        <dd>{grid.decidedLabel}</dd>
      </dl>
      {!grid.editable && <p>Cet audit n’est plus à relire : la grille est en lecture seule.</p>}
      <PageEvidence grid={grid} />
      <Filters grid={grid} />
      <p>
        {grid.shownCount} critère{s} affiché{s} sur 106
      </p>
      {grid.themes.length === 0 ? (
        <p>Aucun critère ne correspond à ces filtres.</p>
      ) : (
        grid.themes.map((theme) => <ThemeTable key={theme.number} theme={theme} />)
      )}
    </>
  );
}

/** Preuves de la page (spec 5.4, §4.2) et constats hors grille (§5). */
function PageEvidence({ grid }: Readonly<{ grid: PageGrid }>) {
  return (
    <section aria-labelledby="preuves-page">
      <h2 id="preuves-page">Preuves de la page</h2>
      <ul>
        <li>
          <a href={grid.evidence.screenshotHref}>Capture pleine page (PNG)</a>
        </li>
        <li>
          <a href={grid.evidence.domHref}>DOM rendu (texte)</a>
        </li>
        {grid.unmapped !== null && (
          <li>
            <a href={grid.unmapped.href}>{grid.unmapped.label}</a>
          </li>
        )}
      </ul>
    </section>
  );
}

/** Filtres en GET : l'adresse garde le choix, sans JavaScript. */
function Filters({ grid }: Readonly<{ grid: PageGrid }>) {
  return (
    <form method="get" action={reviewPaths.grid(grid.auditId, grid.page.id)}>
      <fieldset>
        <legend>Filtrer les critères</legend>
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
        <p>
          <Button type="submit">Filtrer</Button>
        </p>
      </fieldset>
    </form>
  );
}

function ThemeTable({ theme }: Readonly<{ theme: GridTheme }>) {
  const headingId = `thematique-${theme.number}`;
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId}>
        Thématique {theme.number} : {theme.title}
      </h2>
      <DataTable
        caption={`Critères de la thématique ${theme.number} : ${theme.title}`}
        columns={[
          { key: 'criterion', header: 'Critère' },
          { key: 'title', header: 'Intitulé' },
          { key: 'proposed', header: 'Proposition' },
          { key: 'findings', header: 'Constats' },
          { key: 'final', header: 'Statut final' },
          { key: 'images', header: 'Images' },
        ]}
        rows={theme.rows.map((row) => ({
          key: row.criterion,
          header: <a href={row.href}>{row.criterion}</a>,
          cells: [
            row.title,
            <StatusTag key="proposed" status={row.proposedStatus} />,
            row.findingsLabel,
            row.finalLabel,
            row.attachmentCount === 0 ? '' : String(row.attachmentCount),
          ],
        }))}
      />
    </section>
  );
}
