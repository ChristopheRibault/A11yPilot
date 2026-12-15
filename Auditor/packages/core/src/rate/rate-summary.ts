import type { CriterionId } from '../model/index.ts';
import type { AuditReport } from '../store/types.ts';
import {
  computeConformityRate,
  type ConformityLevel,
  type ConformityRate,
  type SampleCriterionStatus,
} from './conformity-rate.ts';
import { formatRate } from './format-rate.ts';
import { rateInputFrom } from './rate-input.ts';

// Taux de conformité tel qu'affiché (spec 5.5, §3.5) : application, rapport HTML (5.7).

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

/**
 * « Il reste 37 critères à décider. », « Il reste 1 critère à décider. » ; avec le total : « Il reste
 * 37 critères à décider sur 318. »
 */
export function remainingLabel(notTested: number, total?: number): string {
  const criteria = notTested === 1 ? 'critère' : 'critères';
  const of = total === undefined ? '' : ` sur ${total}`;
  return `Il reste ${notTested} ${criteria} à décider${of}.`;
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
