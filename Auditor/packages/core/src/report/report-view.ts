import type { CriterionId } from '../model/index.ts';
import {
  NOTHING_TO_FINISH,
  SAMPLE_STATUS_LABELS,
  criterionSampleStatus,
  formatRate,
  rateSummary,
  remainingLabel,
  reportRate,
  type ConformityRate,
  type RateSummary,
  type SampleCriterionStatus,
} from '../rate/index.ts';
import { plainText, type RgaaReferential } from '../referential/index.ts';
import type {
  Attachment,
  AuditReport,
  AuditReportPage,
  AuditStatus,
  UserImpact,
} from '../store/types.ts';
import { auditTitle, formatDateTime, pageHeading } from './format.ts';
import { AUDIT_STATUS_LABELS, IMPACT_LABELS, PAGE_TYPE_LABELS } from './labels.ts';

// Contenu du rapport d'audit (spec 5.5, §5.2 ; UI.8, §5.1) : décisions de l'auditeur seulement.

export interface ReportPageRow {
  id: string;
  /** « Page 1 · Accueil » ; « Page 3 » sans titre propre. */
  heading: string;
  typeLabel: string | null;
  url: string;
  /** « 86,7 % », « Sans objet » (page entièrement non applicable), « Non auditée », « — » (pas de taux). */
  rateLabel: string;
}

export interface ReportCriterionRow {
  criterion: string;
  /** Intitulé officiel sans liens. */
  title: string;
  status: SampleCriterionStatus;
  /** « Conforme », « Non conforme », « Non testé », « Non applicable ». */
  statusLabel: string;
  /** « Page 1 », « Page 3 » : pages où le critère est non conforme, dans l'ordre du plan. */
  failedPages: string[];
}

export interface ReportTheme {
  number: number;
  title: string;
  anchor: string;
  /** « 3 non conformes, 6 conformes ». */
  countLabel: string;
  /** Au moins un critère non conforme : thématique dépliée d'office. */
  hasFailure: boolean;
  rows: ReportCriterionRow[];
}

export interface ReportNonConformityView {
  description: string;
  recommendation: string | null;
  impact: UserImpact | null;
  /** « Mineur », « Majeur », « Bloquant » ; `null` si non précisé. */
  impactLabel: string | null;
  quickWin: boolean;
}

export interface ReportFailedCriterion {
  criterion: CriterionId;
  title: string;
  nonConformities: ReportNonConformityView[];
  comment: string | null;
  /** Images de l'auditeur, dans l'ordre d'ajout. */
  images: Attachment[];
}

export interface ReportPageFailures {
  id: string;
  anchor: string;
  /** « Page 1 · Accueil ». */
  heading: string;
  /** « page 1 », dans une phrase. */
  shortLabel: string;
  url: string;
  /** « 3 critères non conformes », « Aucun critère non conforme ». */
  countLabel: string;
  /** Critères non conformes avec une description, un commentaire ou une image. */
  detailed: ReportFailedCriterion[];
  /** Critères non conformes où rien n'est saisi : regroupés en une liste (spec UI.8, §3.4). */
  undetailed: CriterionId[];
}

/** Non-conformités saisies sur les critères non conformes (spec UI.8, §3.2). */
export interface ReportNonConformityCounts {
  total: number;
  /** Du plus grave au non précisé ; impacts absents omis. */
  byImpact: { impact: UserImpact | null; label: string; count: number }[];
  /** « 2 faciles à corriger » ; `null` s'il n'y en a pas. */
  quickWinLabel: string | null;
}

/** Rapport d'audit, sans lien : écran de l'application et fichier HTML (spec 5.7, §5). */
export interface ReportView {
  title: string;
  status: AuditStatus;
  statusLabel: string;
  /** « Camille · RGAA 4.1.2 · terminé le 14 décembre 2026 à 18:00 ». */
  metaLine: string;
  /** « Audit réalisé avec l’aide de A11Y Auditor 0.0.0 : propositions de l’outil relues et décidées par l’auditeur. » */
  toolLabel: string;
  /** Audit non terminé : « Relecture en cours : … » ; `null` quand le taux est affiché. */
  pendingMessage: string | null;
  /** Audit terminé et complet seulement. */
  rate: RateSummary | null;
  /** Critères de l'échantillon par statut, dans l'ordre d'affichage ; statuts absents omis. */
  criteria: { status: SampleCriterionStatus; count: number }[];
  nonConformities: ReportNonConformityCounts;
  /** « Échantillon incomplet : 1 page n’a pas pu être auditée (Page 2 · Absente). Elle n’entre pas dans le taux. » */
  sampleWarning: string | null;
  pages: ReportPageRow[];
  /** 106 critères, une section par thématique. */
  themes: ReportTheme[];
  /** Pages auditées, dans l'ordre du plan. */
  failures: ReportPageFailures[];
}

const PENDING = 'Relecture en cours : le taux de conformité sera calculé';

type AuditedPage = Extract<AuditReportPage, { audited: true }>;

/** Rang de la page dans le plan. */
const indexOf = (report: AuditReport, page: AuditReportPage): number => report.pages.indexOf(page);

const headingOf = (report: AuditReport, page: AuditReportPage): string =>
  pageHeading(
    indexOf(report, page),
    page.planned.label ?? (page.audited ? page.title : null),
    page.planned.url,
  );

/** Taux affiché : audit terminé et complet seulement. */
const shownRate = (report: AuditReport, rate: ConformityRate) =>
  report.status === 'done' && rate.kind === 'complete' ? rate : null;

function pendingMessage(rate: ConformityRate, shown: boolean): string | null {
  if (shown) return null;
  if (rate.kind === 'complete') return `${PENDING} à la fin de l’audit.`;
  if (rate.pages.length === 0) return NOTHING_TO_FINISH;
  return `${PENDING} quand chaque critère aura un statut. ${remainingLabel(rate.notTested)}`;
}

/**
 * « Échantillon incomplet : 1 page n’a pas pu être auditée (Page 2 · Absente). » suivi de la
 * conséquence, au singulier ou au pluriel ; `null` si toutes les pages sont auditées.
 */
export function sampleWarning(
  report: AuditReport,
  one = 'Elle n’entre pas dans le taux.',
  many = 'Elles n’entrent pas dans le taux.',
): string | null {
  const failed = report.pages
    .filter((page) => !page.audited)
    .map((page) => headingOf(report, page));
  if (failed.length === 0) return null;
  const list = failed.join(', ');
  return failed.length === 1
    ? `Échantillon incomplet : 1 page n’a pas pu être auditée (${list}). ${one}`
    : `Échantillon incomplet : ${failed.length} pages n’ont pas pu être auditées (${list}). ${many}`;
}

function pageRows(
  report: AuditReport,
  rate: Extract<ConformityRate, { kind: 'complete' }> | null,
): ReportPageRow[] {
  const rates = new Map(rate?.pages.map((page) => [page.id, page.rate.value]) ?? []);
  return report.pages.map((page) => {
    let rateLabel = '—';
    if (!page.audited) rateLabel = 'Non auditée';
    else if (rates.has(page.id)) {
      const value = rates.get(page.id) ?? null;
      rateLabel = value === null ? 'Sans objet' : formatRate(value);
    }
    return {
      id: page.id,
      heading: headingOf(report, page),
      typeLabel: page.planned.type === undefined ? null : PAGE_TYPE_LABELS[page.planned.type],
      url: page.planned.url,
      rateLabel,
    };
  });
}

/** Ordre d'affichage des statuts : ce qui est à corriger d'abord. */
const STATUS_ORDER: readonly SampleCriterionStatus[] = [
  'not_validated',
  'validated',
  'not_applicable',
  'not_tested',
];

function countByStatus(
  rows: readonly ReportCriterionRow[],
): { status: SampleCriterionStatus; count: number }[] {
  return STATUS_ORDER.map((status) => ({
    status,
    count: rows.filter((row) => row.status === status).length,
  })).filter((item) => item.count > 0);
}

/** Libellés accordés des décomptes d'une thématique. */
const STATUS_NOUNS: Readonly<Record<SampleCriterionStatus, readonly [string, string]>> = {
  not_validated: ['non conforme', 'non conformes'],
  validated: ['conforme', 'conformes'],
  not_applicable: ['non applicable', 'non applicables'],
  not_tested: ['non testé', 'non testés'],
};

/** « 3 non conformes, 6 conformes ». */
const themeCountLabel = (rows: readonly ReportCriterionRow[]): string =>
  countByStatus(rows)
    .map(({ status, count }) => `${count} ${STATUS_NOUNS[status][count > 1 ? 1 : 0]}`)
    .join(', ');

function themes(
  referential: RgaaReferential,
  report: AuditReport,
  audited: readonly AuditedPage[],
): ReportTheme[] {
  const statuses = audited.map(
    (page) => new Map(page.criteria.map((row) => [row.criterion, row.finalStatus])),
  );
  return referential.themes.map((theme) => {
    const rows = referential.criteria
      .filter((criterion) => criterion.theme === theme.number)
      .map((criterion) => {
        const onPages = statuses.map((page) => page.get(criterion.id) ?? null);
        const status: SampleCriterionStatus =
          onPages.length === 0 ? 'not_tested' : criterionSampleStatus(onPages);
        return {
          criterion: criterion.id,
          title: plainText(criterion.title),
          status,
          statusLabel: SAMPLE_STATUS_LABELS[status],
          failedPages: audited
            .filter((_, index) => statuses[index]?.get(criterion.id) === 'NC')
            .map((page) => `Page ${indexOf(report, page) + 1}`),
        };
      });
    return {
      number: theme.number,
      title: theme.title,
      anchor: `thematique-${theme.number}`,
      countLabel: themeCountLabel(rows),
      hasFailure: rows.some((row) => row.status === 'not_validated'),
      rows,
    };
  });
}

/** Décompte sur les critères non conformes seulement, comme les non-conformités du rapport. */
function nonConformityCounts(failures: readonly ReportPageFailures[]): ReportNonConformityCounts {
  const all = failures.flatMap((page) => page.detailed).flatMap((row) => row.nonConformities);
  const quickWins = all.filter((nc) => nc.quickWin).length;
  const impacts: readonly (UserImpact | null)[] = ['bloquant', 'majeur', 'mineur', null];
  return {
    total: all.length,
    byImpact: impacts
      .map((impact) => ({
        impact,
        label: impact === null ? 'Impact non précisé' : IMPACT_LABELS[impact],
        count: all.filter((nc) => nc.impact === impact).length,
      }))
      .filter((item) => item.count > 0),
    quickWinLabel:
      quickWins === 0 ? null : `${quickWins} facile${quickWins > 1 ? 's' : ''} à corriger`,
  };
}

/** « 3 critères non conformes », « Aucun critère non conforme ». */
function failedCountLabel(count: number): string {
  if (count === 0) return 'Aucun critère non conforme';
  return count === 1 ? '1 critère non conforme' : `${count} critères non conformes`;
}

const hasDetail = (row: ReportFailedCriterion): boolean =>
  row.nonConformities.length > 0 || row.comment !== null || row.images.length > 0;

function failures(
  referential: RgaaReferential,
  report: AuditReport,
  page: AuditedPage,
): ReportPageFailures {
  const failed = page.criteria
    .filter((row) => row.finalStatus === 'NC')
    .map((row): ReportFailedCriterion => ({
      criterion: row.criterion,
      title: plainText(referential.get(row.criterion).title),
      nonConformities: row.nonConformities.map((nc) => ({
        description: nc.description,
        recommendation: nc.recommendation,
        impact: nc.impact,
        impactLabel: nc.impact === null ? null : IMPACT_LABELS[nc.impact],
        quickWin: nc.quickWin,
      })),
      comment: row.comment,
      images: row.attachments,
    }));
  return {
    id: page.id,
    anchor: `non-conformites-${page.id}`,
    heading: headingOf(report, page),
    shortLabel: `page ${indexOf(report, page) + 1}`,
    url: page.planned.url,
    countLabel: failedCountLabel(failed.length),
    detailed: failed.filter(hasDetail),
    undetailed: failed.filter((row) => !hasDetail(row)).map((row) => row.criterion),
  };
}

/** « Camille · RGAA 4.1.2 · terminé le 14 décembre 2026 à 18:00 ». */
function metaLine(report: AuditReport, timeZone: string): string {
  const finished =
    report.status === 'done' && report.finishedAt !== null
      ? `terminé le ${formatDateTime(report.finishedAt, timeZone)}`
      : null;
  return [report.auditor, `RGAA ${report.rgaaVersion}`, finished]
    .filter((part) => part !== null)
    .join(' · ');
}

/** Contenu du rapport d'un audit qui a des résultats (à relire ou terminé). */
export function reportViewOf(
  report: AuditReport,
  referential: RgaaReferential,
  timeZone: string,
): ReportView {
  const rate = reportRate(
    report,
    referential.criteria.map((criterion) => criterion.id),
  );
  const shown = shownRate(report, rate);
  const audited = report.pages.filter((page): page is AuditedPage => page.audited);
  const themeResults = themes(referential, report, audited);
  const pageFailures = audited.map((page) => failures(referential, report, page));
  return {
    title: auditTitle(report.name, report.createdAt, timeZone),
    status: report.status,
    statusLabel: AUDIT_STATUS_LABELS[report.status],
    metaLine: metaLine(report, timeZone),
    toolLabel: `Audit réalisé avec l’aide de A11Y Auditor ${report.engine.version} : propositions de l’outil relues et décidées par l’auditeur.`,
    pendingMessage: pendingMessage(rate, shown !== null),
    rate: shown === null ? null : rateSummary(shown, report.rgaaVersion),
    criteria: countByStatus(themeResults.flatMap((theme) => theme.rows)),
    nonConformities: nonConformityCounts(pageFailures),
    sampleWarning: sampleWarning(report),
    pages: pageRows(report, shown),
    themes: themeResults,
    failures: pageFailures,
  };
}
