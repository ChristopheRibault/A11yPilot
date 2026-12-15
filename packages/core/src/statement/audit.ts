import type { CriterionId } from '../model/index.ts';
import { computeConformityRate, rateInputFrom, type ConformityLevel } from '../rate/index.ts';
import { plainText, type RgaaReferential } from '../referential/index.ts';
import type { AuditReport, AuditReportPage } from '../store/types.ts';

// Ce que l'audit apporte à la déclaration (spec 5.6, §3) : décisions de l'auditeur seulement.

export interface StatementFailure {
  criterion: CriterionId;
  /** Intitulé officiel, sans liens Markdown. */
  title: string;
  /** Descriptions de l'auditeur, identiques regroupées ; vide si rien n'est saisi. */
  descriptions: string[];
}

export interface StatementAudit {
  rgaaVersion: string;
  level: ConformityLevel;
  /** Taux entre 0 et 1. */
  globalRate: number;
  averageRate: number | null;
  /** Critères non conformes sur l'échantillon, dans l'ordre du référentiel. */
  failures: StatementFailure[];
  /** Pages auditées ; `title` : `null` si la page n'a pas de titre propre. */
  pages: { title: string | null; url: string }[];
}

export type StatementAuditResult =
  | { ok: true; audit: StatementAudit }
  | { ok: false; reason: 'not_finished' | 'incomplete' | 'not_applicable' };

type AuditedPage = Extract<AuditReportPage, { audited: true }>;

/** Descriptions des pages où le critère est non conforme : espaces réduits, identiques regroupées. */
function descriptionsOf(pages: readonly AuditedPage[], criterion: CriterionId): string[] {
  const descriptions = pages
    .flatMap((page) => page.criteria)
    .filter((row) => row.criterion === criterion && row.finalStatus === 'NC')
    .flatMap((row) => row.nonConformities)
    .map((nc) => nc.description.replaceAll(/\s+/g, ' ').trim())
    .filter((description) => description !== '');
  return [...new Set(descriptions)];
}

function pageOf({ planned, title, finalUrl }: AuditedPage): StatementAudit['pages'][number] {
  const name = planned.label ?? title;
  return { title: name === finalUrl || name === planned.url ? null : name, url: finalUrl };
}

/** Audit terminé, complet et avec un taux ; sinon la raison du refus (spec 5.6, §4, règle 1). */
export function statementAuditFrom(
  report: AuditReport,
  referential: RgaaReferential,
): StatementAuditResult {
  if (report.status !== 'done') return { ok: false, reason: 'not_finished' };
  const criteria = referential.criteria.map((criterion) => criterion.id);
  const rate = computeConformityRate(rateInputFrom(report, criteria));
  if (rate.kind === 'incomplete') return { ok: false, reason: 'incomplete' };
  if (rate.level === null || rate.global.value === null) {
    return { ok: false, reason: 'not_applicable' };
  }
  const pages = report.pages.filter((page): page is AuditedPage => page.audited);
  const failed = new Set(
    pages
      .flatMap((page) => page.criteria)
      .filter((row) => row.finalStatus === 'NC')
      .map((row) => row.criterion),
  );
  return {
    ok: true,
    audit: {
      rgaaVersion: report.rgaaVersion,
      level: rate.level,
      globalRate: rate.global.value,
      averageRate: rate.average,
      failures: criteria
        .filter((criterion) => failed.has(criterion))
        .map((criterion) => ({
          criterion,
          title: plainText(referential.get(criterion).title),
          descriptions: descriptionsOf(pages, criterion),
        })),
      pages: pages.map((page) => pageOf(page)),
    },
  };
}
