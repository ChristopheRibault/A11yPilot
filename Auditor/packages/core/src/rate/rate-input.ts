import type { CriterionId } from '../model/index.ts';
import type { AuditReport } from '../store/types.ts';
import type { RateInput } from './conformity-rate.ts';

/** Entrée du calcul : statuts finaux des pages auditées, dans l'ordre du plan. */
export function rateInputFrom(report: AuditReport, criteria: readonly CriterionId[]): RateInput {
  return {
    criteria,
    pages: report.pages.flatMap((page) =>
      page.audited
        ? [
            {
              id: page.id,
              statuses: Object.fromEntries(
                page.criteria.flatMap((row) =>
                  row.finalStatus === null ? [] : [[row.criterion, row.finalStatus]],
                ),
              ),
            },
          ]
        : [],
    ),
  };
}
