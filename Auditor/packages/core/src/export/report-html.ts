import type { SampleCriterionStatus } from '../rate/index.ts';
import { escapeHtml } from '../report/escape-html.ts';
import type {
  ReportCriterionRow,
  ReportFailedCriterion,
  ReportNonConformityView,
  ReportPageFailures,
  ReportTheme,
  ReportView,
} from '../report/report-view.ts';
import { SAMPLE_STATUS_LABELS } from '../rate/index.ts';
import type { Attachment, UserImpact } from '../store/types.ts';

// Rapport d'audit en un seul fichier HTML (spec 5.7, §5) : ni script, ni ressource distante, ni lien
// vers l'application. Même contenu que l'écran du rapport (`ReportView`).

/** Adresse `data:` des images jointes, par identifiant ; absente : image non jointe. */
export type EmbeddedImages = ReadonlyMap<number, string>;

/** Couleurs de l'application ; tableaux en lignes empilées sur un écran étroit. */
const STYLE = `
body { margin: 0 auto; padding: 1.5rem; max-width: 60rem; font-family: system-ui, sans-serif; line-height: 1.5; color: #1e1e1e; background: #fff; overflow-wrap: anywhere; }
h1, h2, h3, h4 { line-height: 1.25; color: #1b2a4a; }
h2 { margin-top: 2.5rem; padding-bottom: 0.25rem; border-bottom: 2px solid #1b2a4a; }
h3 { margin-top: 2rem; }
a { color: #0b4fa8; }
a:focus-visible { outline: 3px solid #d64d00; outline-offset: 2px; }
table { width: 100%; border-collapse: collapse; }
caption { padding-block: 0.5rem; text-align: left; color: #555; }
th, td { padding: 0.5rem; border-bottom: 1px solid #d5dae2; text-align: left; vertical-align: top; font-weight: normal; }
thead th { font-weight: 600; background: #f4f6f9; }
tbody th { font-weight: 600; }
.notice { padding: 0.75rem 1rem; border-left: 4px solid #6b4a00; background: #fff4d6; }
.figure { font-size: 2rem; font-weight: 700; margin-block: 0.5rem; }
.tag { display: inline-block; padding: 0.1rem 0.6rem; border-radius: 1rem; font-size: 0.875rem; font-weight: 600; background: #eceff3; color: #3d4652; }
.danger { background: #fbe9e9; color: #8a1c1c; }
.warning { background: #fff4d6; color: #6b4a00; }
.success { background: #e6f4ea; color: #1d5e2c; }
.criterion { margin-block: 1.5rem; padding: 0.25rem 1rem; border: 1px solid #d5dae2; border-radius: 0.375rem; }
.text { white-space: pre-line; }
figure { margin: 1rem 0; }
figure img { display: block; max-width: 100%; max-height: 25rem; border: 1px solid #d5dae2; }
figcaption, .muted { color: #555; font-size: 0.875rem; }
@media (max-width: 40rem) {
  body { padding: 1rem; }
  table, caption, tbody, tr, th, td { display: block; }
  thead { display: none; }
  tbody tr { padding-block: 0.5rem; border-bottom: 1px solid #d5dae2; }
  tbody th, td { padding: 0.15rem 0; border: 0; }
  td:empty { display: none; }
}
@media print {
  body { padding: 0; max-width: none; }
  nav { display: none; }
  tr, figure { break-inside: avoid; }
  h2, h3, h4 { break-after: avoid; }
}
`;

const STATUS_TONES: Readonly<Record<SampleCriterionStatus, string>> = {
  not_validated: 'danger',
  validated: 'success',
  not_applicable: 'neutral',
  not_tested: 'neutral',
};

const IMPACT_TONES: Readonly<Record<UserImpact, string>> = {
  bloquant: 'danger',
  majeur: 'warning',
  mineur: 'neutral',
};

const tag = (label: string, tone: string): string =>
  `<span class="tag ${tone}">${escapeHtml(label)}</span>`;

const impactTag = (impact: UserImpact | null, label: string): string =>
  tag(label, impact === null ? 'neutral' : IMPACT_TONES[impact]);

const paragraph = (text: string, className?: string): string =>
  `<p${className === undefined ? '' : ` class="${className}"`}>${escapeHtml(text)}</p>`;

const notice = (text: string | null): string => (text === null ? '' : paragraph(text, 'notice'));

/** Texte libre de l'auditeur, retours à la ligne gardés. */
const labelled = (label: string, text: string): string =>
  `<p class="text"><strong>${escapeHtml(label)} :</strong> ${escapeHtml(text)}</p>`;

const list = (items: readonly string[]): string =>
  items.length === 0 ? '' : `<ul>\n${items.map((item) => `<li>${item}</li>`).join('\n')}\n</ul>`;

const lines = (...parts: readonly string[]): string =>
  parts.filter((part) => part !== '').join('\n');

/** Tableau dont la première cellule de chaque ligne est un en-tête ; cellules déjà en HTML. */
function table(
  caption: string,
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  const head = headers.map((header) => `<th scope="col">${escapeHtml(header)}</th>`).join('');
  const body = rows.map(([first = '', ...cells]) => {
    const rest = cells.map((cell) => `<td>${cell}</td>`).join('');
    return `<tr><th scope="row">${first}</th>${rest}</tr>`;
  });
  return lines(
    '<table>',
    `<caption>${escapeHtml(caption)}</caption>`,
    `<thead><tr>${head}</tr></thead>`,
    `<tbody>\n${body.join('\n')}\n</tbody>`,
    '</table>',
  );
}

function summary({ rate, criteria, nonConformities }: ReportView): string {
  const conformity =
    rate === null
      ? ''
      : lines(
          '<h3>Conformité</h3>',
          rate.globalLabel === null ? '' : paragraph(rate.globalLabel, 'figure'),
          rate.levelLabel === null ? '' : `<p><strong>${escapeHtml(rate.levelLabel)}</strong></p>`,
          paragraph(rate.sentence),
          rate.averageLabel === null ? '' : paragraph(rate.averageLabel),
        );
  return lines(
    '<h2 id="synthese">Synthèse</h2>',
    conformity,
    '<h3>Critères</h3>',
    list(
      criteria.map(
        ({ status, count }) =>
          `${tag(SAMPLE_STATUS_LABELS[status], STATUS_TONES[status])} ${count}`,
      ),
    ),
    '<h3>Non-conformités</h3>',
    paragraph(`Total : ${nonConformities.total}`),
    list(
      nonConformities.byImpact.map(
        ({ impact, label, count }) => `${impactTag(impact, label)} ${count}`,
      ),
    ),
    nonConformities.quickWinLabel === null ? '' : paragraph(nonConformities.quickWinLabel),
  );
}

const link = (anchor: string, text: string): string =>
  `<a href="#${escapeHtml(anchor)}">${escapeHtml(text)}</a>`;

function contents({ failures, themes }: ReportView): string {
  const pages = failures.map((page) => link(page.anchor, `${page.heading} : ${page.countLabel}`));
  const results = themes.map((theme) =>
    link(theme.anchor, `${theme.number}. ${theme.title} : ${theme.countLabel}`),
  );
  return lines(
    '<nav aria-labelledby="sommaire">',
    '<h2 id="sommaire">Sommaire</h2>',
    list([
      link('echantillon', 'Échantillon'),
      link('non-conformites', 'Non-conformités par page') + list(pages),
      link('resultats', 'Résultats par critère') + list(results),
    ]),
    '</nav>',
  );
}

const sample = ({ pages }: ReportView): string =>
  lines(
    '<h2 id="echantillon">Échantillon</h2>',
    table(
      'Pages de l’échantillon',
      ['Page', 'Type', 'Adresse', 'Taux'],
      pages.map((page) =>
        [page.heading, page.typeLabel ?? '', page.url, page.rateLabel].map(escapeHtml),
      ),
    ),
  );

function nonConformity(nc: ReportNonConformityView): string {
  const quickWin = nc.quickWin ? tag('Facile à corriger', 'neutral') : '';
  const impact =
    nc.impactLabel === null
      ? ''
      : `<strong>Impact :</strong> ${impactTag(nc.impact, nc.impactLabel)}`;
  const tags = [impact, quickWin].filter((part) => part !== '').join(' ');
  return lines(
    paragraph(nc.description, 'text'),
    nc.recommendation === null ? '' : labelled('Recommandation', nc.recommendation),
    tags === '' ? '' : `<p>${tags}</p>`,
  );
}

function figure({ id, caption }: Attachment, images: EmbeddedImages): string {
  const src = images.get(id);
  if (src === undefined) return paragraph(`${caption} (image non jointe)`, 'muted');
  const text = escapeHtml(caption);
  return `<figure><img src="${escapeHtml(src)}" alt="${text}"><figcaption>${text}</figcaption></figure>`;
}

function failedCriterion(row: ReportFailedCriterion, images: EmbeddedImages): string {
  return lines(
    '<div class="criterion">',
    `<h4>Critère ${escapeHtml(row.criterion)} : ${escapeHtml(row.title)}</h4>`,
    list(row.nonConformities.map(nonConformity)),
    row.comment === null ? '' : labelled('Commentaire de l’auditeur', row.comment),
    ...row.images.map((image) => figure(image, images)),
    '</div>',
  );
}

const pageFailures = (page: ReportPageFailures, images: EmbeddedImages): string =>
  lines(
    `<h3 id="${escapeHtml(page.anchor)}">${escapeHtml(page.heading)}</h3>`,
    paragraph(page.url, 'muted'),
    paragraph(page.countLabel),
    ...page.detailed.map((row) => failedCriterion(row, images)),
    page.undetailed.length === 0
      ? ''
      : paragraph(`Sans description : ${page.undetailed.join(', ')}`),
  );

const resultRow = (row: ReportCriterionRow): string[] => [
  escapeHtml(row.criterion),
  escapeHtml(row.title),
  tag(row.statusLabel, STATUS_TONES[row.status]),
  escapeHtml(row.failedPages.join(', ')),
];

const themeResults = (theme: ReportTheme): string =>
  lines(
    `<h3 id="${escapeHtml(theme.anchor)}">${theme.number}. ${escapeHtml(theme.title)}</h3>`,
    table(
      `Résultats de la thématique ${theme.number} : ${theme.title}`,
      ['Critère', 'Intitulé', 'Statut', 'Pages non conformes'],
      theme.rows.map(resultRow),
    ),
  );

/** « 2 images ne sont pas jointes à ce fichier : … » ; `null` si toutes le sont. */
function missingImagesNotice(count: number): string | null {
  if (count === 0) return null;
  return count === 1
    ? '1 image n’est pas jointe à ce fichier : sa légende est affichée à sa place.'
    : `${count} images ne sont pas jointes à ce fichier : leur légende est affichée à leur place.`;
}

/** Images du rapport : celles des critères non conformes, dans l'ordre d'affichage. */
export const reportImages = (view: ReportView): Attachment[] =>
  view.failures.flatMap((page) => page.detailed).flatMap((row) => row.images);

/** Page HTML complète et autonome. */
export function reportToHtml(view: ReportView, images: EmbeddedImages): string {
  const title = `Rapport d’audit : ${view.title}`;
  const missing = reportImages(view).filter((image) => !images.has(image.id)).length;
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
${lines(
  `<h1>${escapeHtml(title)}</h1>`,
  paragraph(view.metaLine),
  notice(view.pendingMessage),
  notice(view.sampleWarning),
  notice(missingImagesNotice(missing)),
  summary(view),
  contents(view),
  sample(view),
  '<h2 id="non-conformites">Non-conformités par page</h2>',
  view.failures.length === 0 ? paragraph('Aucune page auditée.') : '',
  ...view.failures.map((page) => pageFailures(page, images)),
  '<h2 id="resultats">Résultats par critère</h2>',
  ...view.themes.map(themeResults),
  paragraph(view.toolLabel, 'muted'),
)}
</main>
</body>
</html>
`;
}
