import {
  computeConformityRate,
  type AuditReport,
  type ConformityLevel,
  type ConformityRate,
  type CriterionId,
  type RateInput,
  type SampleCriterionStatus,
} from '@a11y-auditor/core/store';

// Taux de conformité tel qu'affiché (spec 5.5, §3.5). Ni Next ni React ici (spec 5.1, §4).

export const CONFORMITY_LEVEL_LABELS: Readonly<Record<ConformityLevel, string>> = {
  totale: 'Conformité totale',
  partielle: 'Conformité partielle',
  non_conforme: 'Non conforme',
};

/** Statut d'un critère sur l'échantillon (spec 5.5, §3.2). */
export const SAMPLE_STATUS_LABELS: Readonly<Record<SampleCriterionStatus, string>> = {
  validated: 'Conforme',
  not_validated: 'Non conforme',
  not_tested: 'Non testé',
  not_applicable: 'Non applicable',
};

/** Synthèse d'un taux complet. */
export interface RateSummary {
  /** « 86,7 % des critères du RGAA version 4.1.2 sont respectés. » ; tout non applicable : « Tous les critères sont non applicables : pas de taux. » */
  sentence: string;
  /** « 86,7 % » ; `null` si le taux est sans objet. */
  globalLabel: string | null;
  /** « Conformité partielle »… ; `null` si le taux est sans objet. */
  levelLabel: string | null;
  /** « Taux moyen de conformité des pages : 91,2 % » ; `null` si aucune page n'a de taux. */
  averageLabel: string | null;
  /** Critères de l'échantillon. */
  counts: { compliant: number; failed: number; notApplicable: number };
}

/** Message d'un audit sans page auditée (fin d'audit refusée, section « Fin d'audit »). */
export const NOTHING_TO_FINISH = 'Aucune page auditée : rien à terminer.';

/** Espace insécable, avant « % ». */
const NBSP = '\u00a0';

/**
 * Marge des erreurs d'arrondi des nombres à virgule flottante (0,29 × 1000 = 289,99…). Un taux est une
 * fraction de dénominateur au plus de quelques milliers : un vrai écart avec un millième entier est
 * bien plus grand.
 */
const FLOAT_MARGIN = 1e-6;

/** Pourcentage à une décimale, arrondi vers le bas, virgule décimale, espace insécable : « 86,7 % ». */
export function formatRate(value: number): string {
  const permille = Math.floor(value * 1000 + FLOAT_MARGIN);
  const units = Math.floor(permille / 10);
  const tenths = permille % 10;
  return `${tenths === 0 ? units : `${units},${tenths}`}${NBSP}%`;
}

/**
 * « Il reste 37 critères à décider. », « Il reste 1 critère à décider. » ; avec le total : « Il reste
 * 37 critères à décider sur 318. »
 */
export function remainingLabel(notTested: number, total?: number): string {
  const criteria = notTested === 1 ? 'critère' : 'critères';
  const of = total === undefined ? '' : ` sur ${total}`;
  return `Il reste ${notTested} ${criteria} à décider${of}.`;
}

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

export function rateSummary(
  rate: Extract<ConformityRate, { kind: 'complete' }>,
  rgaaVersion: string,
): RateSummary {
  const { global, level, average } = rate;
  const counts = {
    compliant: global.validated,
    failed: global.failed,
    notApplicable: global.notApplicable,
  };
  const globalLabel = global.value === null ? null : formatRate(global.value);
  return {
    sentence:
      globalLabel === null
        ? 'Tous les critères sont non applicables : pas de taux.'
        : `${globalLabel} des critères du RGAA version ${rgaaVersion} sont respectés.`,
    globalLabel,
    levelLabel: level === null ? null : CONFORMITY_LEVEL_LABELS[level],
    averageLabel:
      average === null ? null : `Taux moyen de conformité des pages : ${formatRate(average)}`,
    counts,
  };
}

/** Taux de l'audit, tiré des seuls statuts finaux de ses pages auditées. */
export function reportRate(report: AuditReport, criteria: readonly CriterionId[]): ConformityRate {
  return computeConformityRate(rateInputFrom(report, criteria));
}

/** Taux d'un audit terminé et complet, pour la liste : « 86,7 % », « Sans objet » ; sinon « — ». */
export function rateLabelOf(rate: ConformityRate): string {
  if (rate.kind !== 'complete') return '—';
  return rate.global.value === null ? 'Sans objet' : formatRate(rate.global.value);
}
