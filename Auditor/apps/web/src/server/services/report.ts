import {
  criterionSampleStatus,
  type AuditReport,
  type AuditReportPage,
  type ConformityRate,
  type SampleCriterionStatus,
  type UserImpact,
} from '@a11y-auditor/core/store';
import type { ServiceContext } from '../context.ts';
import { AUDIT_STATUS_LABELS, AuditNotFoundError, PAGE_TYPE_LABELS } from './audits.ts';
import { auditTitle, formatDateTime } from './format.ts';
import {
  NOTHING_TO_FINISH,
  SAMPLE_STATUS_LABELS,
  formatRate,
  rateSummary,
  remainingLabel,
  reportRate,
  type RateSummary,
} from './rate.ts';
import { reviewPaths } from './review-paths.ts';
import { plainText } from './review.ts';

// Rapport d'audit consultable (spec 5.5, §5.2) : décisions de l'auditeur seulement.

export interface ReportPageRow {
  id: string;
  /** Libellé, sinon titre du document, sinon adresse. */
  title: string;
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
  /** Pages où le critère est non conforme, dans l'ordre du plan. */
  failedPages: string[];
}

export interface ReportTheme {
  number: number;
  title: string;
  rows: ReportCriterionRow[];
}

export interface ReportNonConformityView {
  description: string;
  recommendation: string | null;
  /** « Mineur », « Majeur », « Bloquant » ; `null` si non précisé. */
  impactLabel: string | null;
  quickWin: boolean;
}

export interface ReportFailedCriterion {
  criterion: string;
  title: string;
  /** Vide : l'écran affiche « Aucune non-conformité décrite. » */
  nonConformities: ReportNonConformityView[];
  comment: string | null;
  /** Images de l'auditeur : lien vers le fichier, intitulé par la légende. */
  images: { href: string; caption: string }[];
  /** Écran du critère. */
  reviewHref: string;
}

export interface ReportPageFailures {
  id: string;
  title: string;
  url: string;
  /** Critères non conformes de la page, dans l'ordre du référentiel. */
  criteria: ReportFailedCriterion[];
}

export interface ReportScreen {
  auditId: string;
  title: string;
  auditor: string | null;
  auditHref: string;
  statusLabel: string;
  /** « 14 décembre 2026 à 18:00 » ; `null` si l'audit n'est pas terminé. */
  finishedLabel: string | null;
  /** « RGAA 4.1.2 ». */
  referentialLabel: string;
  /** « Audit réalisé avec l’aide de A11Y Auditor 0.0.0 : propositions de l’outil relues et décidées par l’auditeur. » */
  toolLabel: string;
  /** Audit non terminé : « Relecture en cours : … » ; `null` quand le taux est affiché. */
  pendingMessage: string | null;
  /** Audit terminé et complet seulement. */
  rate: RateSummary | null;
  /** « Échantillon incomplet : 1 page n’a pas pu être auditée (page-2). Elle n’entre pas dans le taux. » */
  sampleWarning: string | null;
  pages: ReportPageRow[];
  /** 106 critères, une section par thématique. */
  themes: ReportTheme[];
  /** Pages auditées, dans l'ordre du plan. */
  failures: ReportPageFailures[];
}

export const IMPACT_LABELS: Readonly<Record<UserImpact, string>> = {
  mineur: 'Mineur',
  majeur: 'Majeur',
  bloquant: 'Bloquant',
};

const PENDING = 'Relecture en cours : le taux de conformité sera calculé';

type AuditedPage = Extract<AuditReportPage, { audited: true }>;

const pageTitle = (page: AuditReportPage): string =>
  page.planned.label ?? (page.audited ? page.title : null) ?? page.planned.url;

/** Taux affiché : audit terminé et complet seulement. */
const shownRate = (report: AuditReport, rate: ConformityRate) =>
  report.status === 'done' && rate.kind === 'complete' ? rate : null;

function pendingMessage(rate: ConformityRate, shown: boolean): string | null {
  if (shown) return null;
  if (rate.kind === 'complete') return `${PENDING} à la fin de l’audit.`;
  if (rate.pages.length === 0) return NOTHING_TO_FINISH;
  return `${PENDING} quand chaque critère aura un statut. ${remainingLabel(rate.notTested)}`;
}

/** « Échantillon incomplet : 1 page n’a pas pu être auditée (page-2). Elle n’entre pas dans le taux. » */
function sampleWarning(report: AuditReport): string | null {
  const failed = report.pages.filter((page) => !page.audited).map((page) => page.id);
  if (failed.length === 0) return null;
  const list = failed.join(', ');
  return failed.length === 1
    ? `Échantillon incomplet : 1 page n’a pas pu être auditée (${list}). Elle n’entre pas dans le taux.`
    : `Échantillon incomplet : ${failed.length} pages n’ont pas pu être auditées (${list}). Elles n’entrent pas dans le taux.`;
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
      title: pageTitle(page),
      typeLabel: page.planned.type === undefined ? null : PAGE_TYPE_LABELS[page.planned.type],
      url: page.planned.url,
      rateLabel,
    };
  });
}

function themes(ctx: ServiceContext, audited: readonly AuditedPage[]): ReportTheme[] {
  const statuses = audited.map(
    (page) => new Map(page.criteria.map((row) => [row.criterion, row.finalStatus])),
  );
  return ctx.referential.themes.map((theme) => ({
    number: theme.number,
    title: theme.title,
    rows: ctx.referential.criteria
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
            .map((page) => page.id),
        };
      }),
  }));
}

function failures(ctx: ServiceContext, auditId: string, page: AuditedPage): ReportPageFailures {
  return {
    id: page.id,
    title: pageTitle(page),
    url: page.planned.url,
    criteria: page.criteria
      .filter((row) => row.finalStatus === 'NC')
      .map((row) => ({
        criterion: row.criterion,
        title: plainText(ctx.referential.get(row.criterion).title),
        nonConformities: row.nonConformities.map((nc) => ({
          description: nc.description,
          recommendation: nc.recommendation,
          impactLabel: nc.impact === null ? null : IMPACT_LABELS[nc.impact],
          quickWin: nc.quickWin,
        })),
        comment: row.comment,
        images: row.attachments.map((image) => ({
          href: reviewPaths.attachment(auditId, image.id),
          caption: image.caption,
        })),
        reviewHref: reviewPaths.criterion(auditId, page.id, row.criterion),
      })),
  };
}

/** Écran du rapport ; audit inconnu ou sans résultats (brouillon, en cours, interrompu) : `AuditNotFoundError`. */
export function getReportScreen(ctx: ServiceContext, auditId: string): ReportScreen {
  const report = ctx.repository.getAuditReport(auditId);
  if (report === null || (report.status !== 'review' && report.status !== 'done')) {
    throw new AuditNotFoundError(auditId);
  }
  const rate = reportRate(
    report,
    ctx.referential.criteria.map((criterion) => criterion.id),
  );
  const shown = shownRate(report, rate);
  const audited = report.pages.filter((page): page is AuditedPage => page.audited);
  return {
    auditId,
    title: auditTitle(report.name, report.createdAt, ctx.timeZone),
    auditor: report.auditor,
    auditHref: `/audits/${auditId}`,
    statusLabel: AUDIT_STATUS_LABELS[report.status],
    finishedLabel:
      report.status === 'done' && report.finishedAt !== null
        ? formatDateTime(report.finishedAt, ctx.timeZone)
        : null,
    referentialLabel: `RGAA ${report.rgaaVersion}`,
    toolLabel: `Audit réalisé avec l’aide de A11Y Auditor ${report.engine.version} : propositions de l’outil relues et décidées par l’auditeur.`,
    pendingMessage: pendingMessage(rate, shown !== null),
    rate: shown === null ? null : rateSummary(shown, report.rgaaVersion),
    sampleWarning: sampleWarning(report),
    pages: pageRows(report, shown),
    themes: themes(ctx, audited),
    failures: audited.map((page) => failures(ctx, auditId, page)),
  };
}
