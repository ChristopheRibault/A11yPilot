import { describe, expect, it } from 'vitest';
import { formatScore, scoreEval, type CaseOutcome } from './score.ts';

// Bilan de la mesure (spec 7.1, §9 et §15.3).

const outcome = (
  key: string,
  truth: CaseOutcome['truth'],
  opinion: CaseOutcome['opinion'],
  fields: Partial<CaseOutcome> = {},
): CaseOutcome => ({ key, truth, opinion, ...fields });
const defect = (opinion: CaseOutcome['opinion'], key = 'a/regle') =>
  outcome(key, 'defect', opinion);
const toolError = (opinion: CaseOutcome['opinion'], key = 'a/regle') =>
  outcome(key, 'tool-error', opinion);
const milestone = (opinion: CaseOutcome['opinion']) =>
  outcome('a/regle', 'tool-error', opinion, { milestone: true });

describe('décomptes', () => {
  it('par règle et au total, vrais défauts et erreurs de l’outil à part', () => {
    const score = scoreEval([
      defect('confirme', 'b/autre'),
      defect('confirme'),
      defect('indecis'),
      toolError('erreur_probable'),
      toolError('confirme'),
      toolError(null),
    ]);
    const empty = { confirme: 0, erreur_probable: 0, indecis: 0, none: 0 };
    expect(score.rules).toEqual([
      { key: 'b/autre', defects: { ...empty, confirme: 1 }, toolErrors: empty },
      {
        key: 'a/regle',
        defects: { ...empty, confirme: 1, indecis: 1 },
        toolErrors: { confirme: 1, erreur_probable: 1, indecis: 0, none: 1 },
      },
    ]);
    expect(score.defects).toEqual({ ...empty, confirme: 2, indecis: 1 });
    expect(score.toolErrors).toEqual({ confirme: 1, erreur_probable: 1, indecis: 0, none: 1 });
  });
});

describe('seuils', () => {
  it('tenus : aucun vrai défaut écarté, la moitié des erreurs reconnues, celles du Jalon D', () => {
    const score = scoreEval([
      defect('indecis'),
      milestone('erreur_probable'),
      toolError('indecis'),
    ]);
    expect(score).toMatchObject({
      milestone: { recognised: 1, total: 1 },
      rulesToRemove: [],
      complete: true,
      passed: true,
    });
  });

  it('un seul vrai défaut écarté : échec, la règle est à retirer', () => {
    const score = scoreEval([
      defect('confirme'),
      defect('erreur_probable', 'b/autre'),
      toolError('erreur_probable'),
    ]);
    expect(score).toMatchObject({ passed: false, rulesToRemove: ['b/autre'] });
  });

  it.each([
    ['moins de la moitié des erreurs reconnues', [toolError('erreur_probable')], 2],
    ['une erreur du Jalon D non reconnue', [milestone('indecis')], 0],
  ])('%s : échec', (_case, outcomes, missed) => {
    const others = Array.from({ length: missed }, () => toolError('confirme'));
    const recognised = Array.from({ length: missed === 0 ? 3 : 0 }, () =>
      toolError('erreur_probable'),
    );
    expect(scoreEval([...outcomes, ...others, ...recognised])).toMatchObject({
      passed: false,
      rulesToRemove: [],
    });
  });

  it('un constat sans avis : mesure incomplète, seuils jamais déclarés tenus', () => {
    expect(scoreEval([defect(null), toolError('erreur_probable')])).toMatchObject({
      complete: false,
      passed: false,
    });
  });

  it('aucun cas : jamais déclarés tenus', () => {
    expect(scoreEval([]).passed).toBe(false);
  });
});

describe('affichage', () => {
  it('une ligne par règle, totaux, seuils et règles à retirer', () => {
    const text = formatScore(
      scoreEval([
        defect('erreur_probable', 'b/autre'),
        defect('confirme'),
        toolError('erreur_probable'),
        milestone('indecis'),
      ]),
    ).join('\n');
    expect(text).toMatch(/a\/regle/);
    expect(text).toMatch(/b\/autre/);
    expect(text).toMatch(/Vrais défauts écartés à tort : 1 sur 2/);
    expect(text).toMatch(/Erreurs de l’outil reconnues : 1 sur 2/);
    expect(text).toMatch(/dont Jalon D : 0 sur 1/);
    expect(text).toMatch(/Règles à retirer : b\/autre/);
    expect(text).toMatch(/Seuils : non tenus/);
  });

  it('mesure incomplète : annoncée', () => {
    expect(formatScore(scoreEval([defect(null)])).join('\n')).toMatch(/1 constat sans avis/);
  });
});
