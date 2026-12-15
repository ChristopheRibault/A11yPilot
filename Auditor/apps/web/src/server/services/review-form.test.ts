import type { CriterionReview, FinalStatus } from '@a11y-auditor/core/store';
import { describe, expect, it } from 'vitest';
import {
  NOT_TESTED,
  PROPOSAL_ORIGIN,
  blankNonConformity,
  nonConformityRows,
  removeNonConformity,
  parseReviewForm,
  readReviewForm,
  reviewFormFrom,
  type NonConformityFields,
  type ReviewFormFields,
} from './review-form.ts';

// Formulaire de saisie d'un critère (spec 5.3, §6.3 et §7).

const fields = (overrides: Partial<ReviewFormFields> = {}): ReviewFormFields => ({
  status: NOT_TESTED,
  reason: '',
  comment: '',
  revision: '0',
  origin: '',
  nonConformities: [],
  ...overrides,
});

const nc = (overrides: Partial<NonConformityFields> = {}): NonConformityFields => ({
  description: 'Logo sans alternative.',
  recommendation: '',
  impact: '',
  quickWin: false,
  source: '',
  ...overrides,
});

const NO_PROPOSAL: { proposedFinal: FinalStatus | null } = { proposedFinal: null };

function values(form: ReviewFormFields, options = NO_PROPOSAL) {
  const result = parseReviewForm(form, options);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

function errors(form: ReviewFormFields, options = NO_PROPOSAL) {
  const result = parseReviewForm(form, options);
  if (result.ok) throw new Error('erreurs attendues');
  return result.errors;
}

describe('readReviewForm : champs de l’envoi', () => {
  it('champs simples et non-conformités dans l’ordre de leur numéro, trous comblés', () => {
    const data = new FormData();
    data.set('statut', 'NC');
    data.set('motif', 'Confirmé.');
    data.set('commentaire', 'Deux images.');
    data.set('revision', '3');
    data.set('origine', PROPOSAL_ORIGIN);
    data.set('nc-0-description', 'Première.');
    data.set('nc-0-recommandation', 'Corriger.');
    data.set('nc-0-impact', 'majeur');
    data.set('nc-0-facile', 'on');
    data.set('nc-0-source', 'axe/image-alt');
    data.set('nc-2-description', 'Troisième.');
    // Spec UI.6, §5.1 : ancienne case, plus lue.
    data.set('nc-2-supprimer', 'on');
    expect(readReviewForm(data)).toEqual({
      status: 'NC',
      reason: 'Confirmé.',
      comment: 'Deux images.',
      revision: '3',
      origin: PROPOSAL_ORIGIN,
      nonConformities: [
        nc({
          description: 'Première.',
          recommendation: 'Corriger.',
          impact: 'majeur',
          quickWin: true,
          source: 'axe/image-alt',
        }),
        blankNonConformity(),
        nc({ description: 'Troisième.' }),
      ],
    });
  });

  it('au-delà de la limite : les lignes en trop sont lues (le contrôle signale la première)', () => {
    const data = new FormData();
    for (let i = 0; i < 52; i++) data.set(`nc-${i}-description`, `NC ${i}`);
    expect(readReviewForm(data).nonConformities).toHaveLength(52);
  });

  it('envoi vide : statut, révision et textes vides, aucune non-conformité', () => {
    expect(readReviewForm(new FormData())).toEqual(fields({ status: '', revision: '' }));
  });

  it('non-conformité vierge', () => {
    expect(blankNonConformity()).toEqual(nc({ description: '' }));
  });
});

describe('parseReviewForm : contrôle de la saisie (spec 5.3, §4 et §7)', () => {
  it('statuts : C, NC, NA ; NT = non testé (null)', () => {
    expect(values(fields({ status: 'C' })).status).toBe('C');
    expect(values(fields({ status: 'NC' })).status).toBe('NC');
    expect(values(fields({ status: 'NA' })).status).toBe('NA');
    expect(values(fields({ status: 'NT' })).status).toBeNull();
  });

  it('statut inconnu ou absent : erreur sur le premier bouton radio', () => {
    for (const status of ['', 'conforme', 'nc']) {
      expect(errors(fields({ status }))).toEqual([
        { fieldId: 'statut-C', message: 'Choisissez un statut.' },
      ]);
    }
  });

  it('textes coupés de leurs espaces ; vides : absents', () => {
    expect(values(fields({ reason: '  Motif.  ', comment: '  Note.  ' }))).toMatchObject({
      reason: 'Motif.',
      comment: 'Note.',
    });
    const empty = values(fields({ reason: '   ', comment: '   ' }));
    expect(empty.comment).toBeNull();
    expect(empty).not.toHaveProperty('reason');
  });

  it('révision : entier lu ; illisible : -1 (le dépôt refusera)', () => {
    expect(values(fields({ revision: '4' })).revision).toBe(4);
    for (const revision of ['', 'abc', '1.5', '-2']) {
      expect(values(fields({ revision })).revision).toBe(-1);
    }
  });

  it('origine « proposition » seulement si le statut est celui repris', () => {
    const proposal = { proposedFinal: 'NC' as const };
    expect(values(fields({ status: 'NC', origin: PROPOSAL_ORIGIN }), proposal).origin).toBe(
      'proposal',
    );
    expect(values(fields({ status: 'C', origin: PROPOSAL_ORIGIN }), proposal).origin).toBe(
      'manual',
    );
    expect(values(fields({ status: 'NC', origin: '' }), proposal).origin).toBe('manual');
    expect(values(fields({ status: 'NC', origin: PROPOSAL_ORIGIN })).origin).toBe('manual');
    // Aucune proposition reprise : « non testé » n'en vient jamais.
    expect(values(fields({ status: NOT_TESTED, origin: PROPOSAL_ORIGIN })).origin).toBe('manual');
  });

  it('non-conformités : valeurs converties, textes coupés ; vides et vierges ignorées', () => {
    const result = values(
      fields({
        nonConformities: [
          nc({
            description: '  Première.  ',
            recommendation: '  Corriger.  ',
            impact: 'bloquant',
            quickWin: true,
            source: 'axe/image-alt',
          }),
          nc({ description: '', source: 'axe/x' }),
          nc({ description: 'Seconde.' }),
        ],
      }),
    );
    expect(result.nonConformities).toEqual([
      {
        description: 'Première.',
        recommendation: 'Corriger.',
        impact: 'bloquant',
        quickWin: true,
        source: 'axe/image-alt',
      },
      {
        description: 'Seconde.',
        recommendation: null,
        impact: null,
        quickWin: false,
        source: null,
      },
    ]);
  });

  it('non-conformité commencée sans description : erreur sur sa description', () => {
    for (const partial of [
      { recommendation: 'Corriger.' },
      { impact: 'mineur' },
      { quickWin: true },
    ]) {
      expect(
        errors(fields({ nonConformities: [nc(), nc({ description: ' ', ...partial })] })),
      ).toEqual([{ fieldId: 'nc-1-description', message: 'Décrivez cette non-conformité.' }]);
    }
  });

  it('impact inconnu : erreur sur le premier bouton radio de l’impact', () => {
    expect(errors(fields({ nonConformities: [nc({ impact: 'grave' })] }))).toEqual([
      { fieldId: 'nc-0-impact-non-precise', message: 'Impact inconnu.' },
    ]);
  });

  it('limites : commentaire 5 000, motif 2 000, description et recommandation 2 000', () => {
    const fieldIds = (form: ReviewFormFields) => errors(form).map((error) => error.fieldId);
    expect(fieldIds(fields({ comment: 'c'.repeat(5001) }))).toEqual(['commentaire']);
    expect(fieldIds(fields({ reason: 'm'.repeat(2001) }))).toEqual(['motif']);
    expect(
      fieldIds(
        fields({
          nonConformities: [
            nc({ description: 'd'.repeat(2001), recommendation: 'r'.repeat(2001) }),
          ],
        }),
      ),
    ).toEqual(['nc-0-description', 'nc-0-recommandation']);
    expect(errors(fields({ comment: 'c'.repeat(5001) }))[0]?.message).toMatch(
      /^Le commentaire ne doit pas dépasser 5\s000 caractères\.$/u,
    );
    // Aux limites exactes : accepté.
    expect(
      values(
        fields({
          comment: 'c'.repeat(5000),
          reason: 'm'.repeat(2000),
          nonConformities: [
            nc({ description: 'd'.repeat(2000), recommendation: 'r'.repeat(2000) }),
          ],
        }),
      ).nonConformities,
    ).toHaveLength(1);
  });

  it('50 non-conformités au plus : une seule erreur, sur la première en trop', () => {
    const many = Array.from({ length: 52 }, (_, i) => nc({ description: `NC ${i}` }));
    expect(errors(fields({ nonConformities: many }))).toEqual([
      { fieldId: 'nc-50-description', message: '50 non-conformités au plus.' },
    ]);
    // Les vides ne comptent pas.
    const withBlank = [...many.slice(0, 50), nc({ description: '' })];
    expect(values(fields({ nonConformities: withBlank })).nonConformities).toHaveLength(50);
  });

  it('erreurs dans l’ordre du formulaire : statut, non-conformités, commentaire, motif (spec UI.6, §3.4)', () => {
    expect(
      errors(
        fields({
          status: 'X',
          reason: 'm'.repeat(2001),
          comment: 'c'.repeat(5001),
          nonConformities: [nc({ description: '', impact: 'grave' })],
        }),
      ).map((error) => error.fieldId),
    ).toEqual(['statut-C', 'nc-0-description', 'nc-0-impact-non-precise', 'commentaire', 'motif']);
  });
});

describe('reviewFormFrom : saisie enregistrée (spec 5.3, §6.3)', () => {
  const review = (overrides: Partial<CriterionReview>): CriterionReview =>
    ({
      finalStatus: null,
      comment: null,
      nonConformities: [],
      revision: 0,
      ...overrides,
    }) as CriterionReview;

  it('statut, commentaire, révision, non-conformités ; motif et origine vides', () => {
    expect(
      reviewFormFrom(
        review({
          finalStatus: 'NC',
          comment: 'Note.',
          revision: 3,
          nonConformities: [
            {
              description: 'Logo.',
              recommendation: null,
              impact: null,
              quickWin: false,
              source: 'axe/image-alt',
            },
          ],
        }),
      ),
    ).toEqual(
      fields({
        status: 'NC',
        comment: 'Note.',
        revision: '3',
        nonConformities: [nc({ description: 'Logo.', source: 'axe/image-alt' })],
      }),
    );
  });

  it('rien d’enregistré : non testé, révision 0', () => {
    expect(reviewFormFrom(review({}))).toEqual(fields());
  });
});

describe('nonConformityRows : lignes affichées (spec 5.3, §6.3)', () => {
  it('aucune : une ligne vierge ; sinon les saisies telles quelles', () => {
    expect(nonConformityRows(fields())).toEqual([blankNonConformity()]);
    const saisies = [nc(), nc({ description: '' })];
    expect(nonConformityRows(fields({ nonConformities: saisies }))).toEqual(saisies);
  });

  it('« Ajouter une non-conformité » : une ligne vierge de plus, 50 au plus', () => {
    expect(nonConformityRows(fields({ nonConformities: [nc()] }), { add: true })).toEqual([
      nc(),
      blankNonConformity(),
    ]);
    const full = Array.from({ length: 50 }, () => nc());
    expect(nonConformityRows(fields({ nonConformities: full }), { add: true })).toHaveLength(50);
  });
});

describe('removeNonConformity : retirer sans JavaScript (spec UI.6, §3.5)', () => {
  const [a, b, c] = ['A.', 'B.', 'C.'].map((description) => nc({ description }));
  const rows = [a, b, c].filter((row) => row !== undefined);

  it('ligne retirée, les autres et le reste de la saisie gardés', () => {
    const before = fields({ status: 'NC', comment: 'Gardé.', nonConformities: rows });
    expect(removeNonConformity(before, 1)).toEqual({ ...before, nonConformities: [a, c] });
  });

  it('seule ligne : plus aucune non-conformité', () => {
    expect(removeNonConformity(fields({ nonConformities: [nc()] }), 0)).toEqual(fields());
  });

  it('rang inconnu : saisie inchangée', () => {
    const before = fields({ nonConformities: rows });
    for (const index of [3, -1, Number.NaN]) {
      expect(removeNonConformity(before, index)).toEqual(before);
    }
  });
});
