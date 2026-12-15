import {
  reportViewOf,
  type ReportFailedCriterion as FailedCriterionView,
  type ReportPageFailures as PageFailuresView,
  type ReportView,
} from '@a11y-auditor/core/store';
import type { ServiceContext } from '../context.ts';
import { AuditNotFoundError } from './audits.ts';
import { reviewPaths } from './review-paths.ts';

// Rapport d'audit consultable (spec 5.5, §5.2 ; UI.8, §5.1) : contenu du cœur, liens de l'application.

export { sampleWarning } from '@a11y-auditor/core/store';
export type {
  ReportCriterionRow,
  ReportNonConformityCounts,
  ReportNonConformityView,
  ReportPageRow,
  ReportTheme,
} from '@a11y-auditor/core/store';

export interface ReportFailedCriterion extends Omit<FailedCriterionView, 'images'> {
  /** Images de l'auditeur : lien vers le fichier, intitulé par la légende. */
  images: { href: string; caption: string }[];
  /** Écran du critère. */
  reviewHref: string;
}

export interface ReportPageFailures extends Omit<PageFailuresView, 'detailed' | 'undetailed'> {
  /** Critères non conformes avec une description, un commentaire ou une image. */
  detailed: ReportFailedCriterion[];
  /** Critères non conformes où rien n'est saisi : regroupés en une liste (spec UI.8, §3.4). */
  undetailed: Pick<ReportFailedCriterion, 'criterion' | 'reviewHref'>[];
}

export interface ReportScreen extends Omit<ReportView, 'failures'> {
  auditId: string;
  auditHref: string;
  /** Pages auditées, dans l'ordre du plan. */
  failures: ReportPageFailures[];
}

function withLinks(auditId: string, page: PageFailuresView): ReportPageFailures {
  const reviewHref = (criterion: string) => reviewPaths.criterion(auditId, page.id, criterion);
  return {
    ...page,
    detailed: page.detailed.map((row) => ({
      ...row,
      images: row.images.map(({ id, caption }) => ({
        href: reviewPaths.attachment(auditId, id),
        caption,
      })),
      reviewHref: reviewHref(row.criterion),
    })),
    undetailed: page.undetailed.map((criterion) => ({
      criterion,
      reviewHref: reviewHref(criterion),
    })),
  };
}

/** Écran du rapport ; audit inconnu ou sans résultats (brouillon, en cours, interrompu) : `AuditNotFoundError`. */
export function getReportScreen(ctx: ServiceContext, auditId: string): ReportScreen {
  const report = ctx.repository.getAuditReport(auditId);
  if (report === null || (report.status !== 'review' && report.status !== 'done')) {
    throw new AuditNotFoundError(auditId);
  }
  const view = reportViewOf(report, ctx.referential, ctx.timeZone);
  return {
    ...view,
    auditId,
    auditHref: `/audits/${auditId}`,
    failures: view.failures.map((page) => withLinks(auditId, page)),
  };
}
