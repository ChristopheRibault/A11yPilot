import type { CriterionId } from '../model/index.ts';
import type { RgaaReferential } from '../referential/index.ts';
import { IMPACT_LABELS } from '../report/labels.ts';
import type {
  AuditReport,
  AuditReportCriterion,
  AuditReportPage,
  NonConformity,
} from '../store/types.ts';

// Contenu de la grille officielle (spec 5.7, §4) : décisions de l'auditeur seulement, calcul pur.

/** Nombre de pages du modèle officiel (feuilles P01 à P20). */
export const GRID_MAX_PAGES = 20;

/** Un tableur refuse ou coupe une cellule de plus de 32 767 caractères. */
export const GRID_CELL_MAX_LENGTH = 32_000;

/** Statuts du modèle officiel. */
export type GridStatus = 'C' | 'NC' | 'NA' | 'NT';

export interface GridCriterion {
  criterion: CriterionId;
  status: GridStatus;
  /** « Modifications à apporter », lignes séparées par `\n` ; vide hors `NC`. */
  changes: string;
}

export interface GridPage {
  title: string;
  url: string;
  /** 106 critères dans l'ordre du référentiel. */
  criteria: GridCriterion[];
}

export interface Grid {
  /** « 14/12/2026 » ou « Audit en cours ». */
  date: string;
  auditor: string;
  context: string;
  site: string;
  /** De 1 à 20 pages, dans l'ordre du plan : la page 3 va dans la feuille P03. */
  pages: GridPage[];
}

export interface GridOptions {
  /** Nom saisi dans la déclaration (5.6) ; vide ou `null` : domaine de la première page. */
  siteName: string | null;
  /** Fuseau de la date de fin (IANA). */
  timeZone: string;
}

export type GridResult =
  | { ok: true; grid: Grid }
  /** Sans résultats ; aucune page auditée ; plus de 20 pages prévues. */
  | { ok: false; reason: 'no_results' | 'no_audited_page' | 'too_many_pages' };

/** Raison d'un refus, pour l'application et la CLI. */
export function gridRefusalMessage(
  reason: Extract<GridResult, { ok: false }>['reason'],
  pageCount: number,
): string {
  switch (reason) {
    case 'no_results':
      return 'Cet audit n’a pas encore de résultats.';
    case 'no_audited_page':
      return 'Aucune page n’a pu être auditée : il n’y a pas de grille à remplir.';
    case 'too_many_pages':
      return `La grille officielle est prévue pour ${GRID_MAX_PAGES} pages au plus ; cet audit en compte ${pageCount}.`;
  }
}

const CUT_NOTICE = '\n[…] Texte coupé : la suite est dans le rapport d’audit.';

function nonConformityText(nc: NonConformity, rank: number | null): string {
  return [
    rank === null ? nc.description : `${rank}. ${nc.description}`,
    nc.recommendation === null ? null : `Recommandation : ${nc.recommendation}`,
    nc.impact === null ? null : `Impact : ${IMPACT_LABELS[nc.impact]}`,
    nc.quickWin ? 'Facile à corriger' : null,
  ]
    .filter((line) => line !== null)
    .join('\n');
}

/** « Modifications à apporter » (spec 5.7, §4.2) : non-conformités, commentaire, nombre d'images. */
function changesOf(row: AuditReportCriterion): string {
  if (row.finalStatus !== 'NC') return '';
  const { nonConformities, comment, attachments } = row;
  const blocks = nonConformities.map((nc, index) =>
    nonConformityText(nc, nonConformities.length > 1 ? index + 1 : null),
  );
  if (comment !== null) blocks.push(`Commentaire : ${comment}`);
  if (attachments.length > 0) {
    const images = attachments.length === 1 ? 'image jointe' : 'images jointes';
    blocks.push(`${attachments.length} ${images} au rapport d’audit.`);
  }
  const text = blocks.join('\n\n');
  if (text.length <= GRID_CELL_MAX_LENGTH) return text;
  return text.slice(0, GRID_CELL_MAX_LENGTH - CUT_NOTICE.length) + CUT_NOTICE;
}

function gridPage(page: AuditReportPage, index: number, referential: RgaaReferential): GridPage {
  const { url, label } = page.planned;
  const name = label ?? (page.audited ? page.title : null);
  const title = name === null || name === url ? `Page ${index + 1}` : name;
  if (!page.audited) {
    return {
      title: `${title} (non auditée)`,
      url,
      criteria: referential.criteria.map(({ id }) => ({
        criterion: id,
        status: 'NA',
        changes: '',
      })),
    };
  }
  const rows = new Map(page.criteria.map((row) => [row.criterion, row]));
  return {
    title,
    url: page.finalUrl,
    criteria: referential.criteria.map(({ id }) => {
      const row = rows.get(id);
      return {
        criterion: id,
        status: row?.finalStatus ?? 'NT',
        changes: row === undefined ? '' : changesOf(row),
      };
    }),
  };
}

function contextOf({ name, engine }: AuditReport): string {
  const tool = `udit réalisé avec l’aide de A11Y Auditor ${engine.version}`;
  return name === null ? `A${tool}` : `${name}, a${tool}`;
}

function dateOf({ status, finishedAt }: AuditReport, timeZone: string): string {
  if (status !== 'done' || finishedAt === null) return 'Audit en cours';
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeZone }).format(
    new Date(finishedAt),
  );
}

/** Grille d'un audit à relire ou terminé ; sinon la raison du refus (spec 5.7, §3 et §4.4). */
export function gridFrom(
  report: AuditReport,
  referential: RgaaReferential,
  options: GridOptions,
): GridResult {
  if (report.status !== 'review' && report.status !== 'done') {
    return { ok: false, reason: 'no_results' };
  }
  if (!report.pages.some((page) => page.audited)) return { ok: false, reason: 'no_audited_page' };
  if (report.pages.length > GRID_MAX_PAGES) return { ok: false, reason: 'too_many_pages' };
  const pages = report.pages.map((page, index) => gridPage(page, index, referential));
  const siteName = options.siteName?.trim() ?? '';
  return {
    ok: true,
    grid: {
      date: dateOf(report, options.timeZone),
      auditor: report.auditor ?? '',
      context: contextOf(report),
      site: siteName === '' ? (URL.parse(pages[0]?.url ?? '')?.hostname ?? '') : siteName,
      pages,
    },
  };
}
