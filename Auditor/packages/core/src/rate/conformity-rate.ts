import type { CriterionId } from '../model/index.ts';
import type { FinalStatus } from '../store/types.ts';

// Taux de conformité (spec 5.5, §3) : calcul pur, sur les seuls statuts finaux de l'auditeur.

/** Statut d'un critère sur l'échantillon (spec 5.5, §3.2). */
export type SampleCriterionStatus = 'validated' | 'not_validated' | 'not_tested' | 'not_applicable';

/** Niveau de conformité de la déclaration (spec 5.5, §2.2). */
export type ConformityLevel = 'totale' | 'partielle' | 'non_conforme';

export interface RatePage {
  id: string;
  /** Statuts finaux de la page ; un critère absent est non testé. */
  statuses: Partial<Record<CriterionId, FinalStatus>>;
}

export interface RateInput {
  /** Critères du référentiel, dans l'ordre. */
  criteria: readonly CriterionId[];
  /** Pages auditées, dans l'ordre du plan. */
  pages: readonly RatePage[];
}

/** Fraction exacte : critères validés sur critères applicables ; `value` : `null` si aucun n'est applicable. */
export interface Ratio {
  validated: number;
  applicable: number;
  value: number | null;
}

export interface PageRate {
  id: string;
  rate: Ratio;
  compliant: number;
  failed: number;
  notApplicable: number;
}

export type ConformityRate =
  | { kind: 'incomplete'; notTested: number; pages: { id: string; notTested: number }[] }
  | {
      kind: 'complete';
      global: Ratio & { failed: number; notApplicable: number };
      level: ConformityLevel | null;
      pages: PageRate[];
      average: number | null;
    };

/** Statut d'un critère sur l'échantillon, à partir de ses statuts sur chaque page (`null` : non testé). */
export function criterionSampleStatus(
  statuses: readonly (FinalStatus | null)[],
): SampleCriterionStatus {
  if (statuses.includes('NC')) return 'not_validated';
  if (statuses.includes(null)) return 'not_tested';
  if (statuses.includes('C')) return 'validated';
  return 'not_applicable';
}

function ratio(validated: number, failed: number): Ratio {
  const applicable = validated + failed;
  return { validated, applicable, value: applicable === 0 ? null : validated / applicable };
}

function levelOf(rate: Ratio): ConformityLevel | null {
  if (rate.value === null) return null;
  if (rate.validated === rate.applicable) return 'totale';
  return rate.value >= 0.5 ? 'partielle' : 'non_conforme';
}

function pageRate(page: RatePage, criteria: readonly CriterionId[]): PageRate {
  let compliant = 0;
  let failed = 0;
  let notApplicable = 0;
  for (const criterion of criteria) {
    const status = page.statuses[criterion];
    if (status === 'C') compliant += 1;
    else if (status === 'NC') failed += 1;
    else if (status === 'NA') notApplicable += 1;
  }
  return { id: page.id, rate: ratio(compliant, failed), compliant, failed, notApplicable };
}

/** Taux global, taux des pages, taux moyen et niveau ; `incomplete` s'il reste un critère non testé. */
export function computeConformityRate(input: RateInput): ConformityRate {
  const { criteria, pages } = input;
  const notTestedByPage = pages.map((page) => ({
    id: page.id,
    notTested: criteria.filter((criterion) => page.statuses[criterion] === undefined).length,
  }));
  const notTested = notTestedByPage.reduce((sum, page) => sum + page.notTested, 0);
  if (pages.length === 0 || notTested > 0) {
    return { kind: 'incomplete', notTested, pages: notTestedByPage };
  }

  let validated = 0;
  let failed = 0;
  let notApplicable = 0;
  for (const criterion of criteria) {
    const status = criterionSampleStatus(pages.map((page) => page.statuses[criterion] ?? null));
    if (status === 'validated') validated += 1;
    else if (status === 'not_validated') failed += 1;
    else notApplicable += 1;
  }
  const global = ratio(validated, failed);
  const pageRates = pages.map((page) => pageRate(page, criteria));
  const values = pageRates.flatMap((page) => (page.rate.value === null ? [] : [page.rate.value]));
  return {
    kind: 'complete',
    global: { ...global, failed, notApplicable },
    level: levelOf(global),
    pages: pageRates,
    average: values.length === 0 ? null : values.reduce((sum, v) => sum + v, 0) / values.length,
  };
}
