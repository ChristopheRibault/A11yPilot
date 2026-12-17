import type { Opinion } from '../opinions.ts';
import type { Truth } from './corpus.ts';

// Bilan d'une mesure (spec 7.1, §9 et §15) : calcul pur.

export interface CaseOutcome {
  key: string;
  truth: Truth;
  milestone?: true;
  /** `null` : aucun avis (appel en échec). */
  opinion: Opinion | null;
}

/** Nombre de cas par avis ; `none` : sans avis. */
export type Tally = Record<Opinion | 'none', number>;

export interface RuleScore {
  key: string;
  defects: Tally;
  toolErrors: Tally;
}

export interface EvalScore {
  /** Dans l'ordre d'apparition. */
  rules: RuleScore[];
  defects: Tally;
  toolErrors: Tally;
  milestone: { recognised: number; total: number };
  /** Règles qui ont écarté un vrai défaut. */
  rulesToRemove: string[];
  /** Chaque cas a un avis. */
  complete: boolean;
  /** Seuils du §9 tenus, sur une mesure complète. */
  passed: boolean;
}

const emptyTally = (): Tally => ({ confirme: 0, erreur_probable: 0, indecis: 0, none: 0 });
const total = (tally: Tally): number => Object.values(tally).reduce((sum, n) => sum + n, 0);

function tallyOf(outcomes: readonly CaseOutcome[], truth: Truth): Tally {
  const tally = emptyTally();
  for (const outcome of outcomes)
    if (outcome.truth === truth) tally[outcome.opinion ?? 'none'] += 1;
  return tally;
}

export function scoreEval(outcomes: readonly CaseOutcome[]): EvalScore {
  const rules = [...new Set(outcomes.map(({ key }) => key))].map((key): RuleScore => {
    const own = outcomes.filter((outcome) => outcome.key === key);
    return { key, defects: tallyOf(own, 'defect'), toolErrors: tallyOf(own, 'tool-error') };
  });
  const defects = tallyOf(outcomes, 'defect');
  const toolErrors = tallyOf(outcomes, 'tool-error');
  const known = outcomes.filter((outcome) => outcome.milestone === true);
  const milestone = {
    recognised: known.filter(({ opinion }) => opinion === 'erreur_probable').length,
    total: known.length,
  };
  const complete = outcomes.length > 0 && defects.none + toolErrors.none === 0;
  return {
    rules,
    defects,
    toolErrors,
    milestone,
    rulesToRemove: rules.filter((rule) => rule.defects.erreur_probable > 0).map(({ key }) => key),
    complete,
    passed:
      complete &&
      defects.erreur_probable === 0 &&
      toolErrors.erreur_probable * 2 >= total(toolErrors) &&
      milestone.recognised === milestone.total,
  };
}

const tallyText = (tally: Tally): string => {
  const { confirme, erreur_probable: dismissed, indecis, none } = tally;
  const parts = [`${confirme} confirmé(s)`, `${dismissed} écarté(s)`, `${indecis} indécis`];
  return [...parts, ...(none > 0 ? [`${none} sans avis`] : [])].join(', ');
};

/** Bilan en clair, pour le terminal. */
export function formatScore(score: EvalScore): string[] {
  const { rules, defects, toolErrors, milestone, rulesToRemove, passed } = score;
  const missing = defects.none + toolErrors.none;
  const counts = (label: string, tally: Tally) =>
    total(tally) === 0 ? [] : [`  ${label} : ${tallyText(tally)}`];
  return [
    ...rules.flatMap((rule) => [
      rule.key,
      ...counts('vrais défauts', rule.defects),
      ...counts('erreurs de l’outil', rule.toolErrors),
    ]),
    '',
    `Vrais défauts écartés à tort : ${defects.erreur_probable} sur ${total(defects)}`,
    `Erreurs de l’outil reconnues : ${toolErrors.erreur_probable} sur ${total(toolErrors)}`,
    `  dont Jalon D : ${milestone.recognised} sur ${milestone.total}`,
    ...(missing > 0
      ? [`Mesure incomplète : ${missing} ${missing > 1 ? 'constats' : 'constat'} sans avis`]
      : []),
    ...(rulesToRemove.length > 0 ? [`Règles à retirer : ${rulesToRemove.join(', ')}`] : []),
    `Seuils : ${passed ? 'tenus' : 'non tenus'}`,
  ];
}
