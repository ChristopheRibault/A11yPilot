import { describe, expect, it } from 'vitest';
import { loadRgaaReferential } from '../referential/index.ts';
import type { FinalStatus } from '../store/types.ts';
import { computeConformityRate, criterionSampleStatus, type RatePage } from './index.ts';

// Taux de conformité (spec 5.5, §3) : méthode officielle, sur les statuts finaux de l'auditeur.

const CRITERIA = ['1.1', '1.2', '1.3', '1.4', '1.5'];
const ALL_CRITERIA = loadRgaaReferential('4.1.2').criteria.map((criterion) => criterion.id);

/** Page dont les statuts sont donnés dans l'ordre de `criteria` ; `null` : non testé (absent). */
function page(id: string, statuses: (FinalStatus | null)[], criteria = CRITERIA): RatePage {
  const entries = criteria.flatMap((criterion, index) => {
    const status = statuses[index] ?? null;
    return status === null ? [] : [[criterion, status] as const];
  });
  return { id, statuses: Object.fromEntries(entries) };
}

/** Page de tous les critères du référentiel au même statut, sauf `overrides`. */
function fullPage(
  id: string,
  status: FinalStatus,
  overrides: Record<string, FinalStatus> = {},
): RatePage {
  return {
    id,
    statuses: { ...Object.fromEntries(ALL_CRITERIA.map((c) => [c, status])), ...overrides },
  };
}

function complete(pages: RatePage[], criteria: readonly string[] = CRITERIA) {
  const rate = computeConformityRate({ criteria, pages });
  if (rate.kind !== 'complete') throw new Error('taux complet attendu');
  return rate;
}

describe('criterionSampleStatus : statut d’un critère sur l’échantillon (spec 5.5, §3.2)', () => {
  it('non conforme sur une seule page : non validé, même s’il reste des pages non testées', () => {
    expect(criterionSampleStatus(['C', 'NC', 'NA'])).toBe('not_validated');
    expect(criterionSampleStatus([null, 'NC', 'C'])).toBe('not_validated');
    expect(criterionSampleStatus(['NC'])).toBe('not_validated');
  });

  it('sinon, non testé sur une page : non testé', () => {
    expect(criterionSampleStatus(['C', null])).toBe('not_tested');
    expect(criterionSampleStatus([null, 'NA'])).toBe('not_tested');
    expect(criterionSampleStatus([null])).toBe('not_tested');
  });

  it('sinon, conforme sur une page : validé (non applicable ailleurs)', () => {
    expect(criterionSampleStatus(['C', 'NA', 'NA'])).toBe('validated');
    expect(criterionSampleStatus(['NA', 'C'])).toBe('validated');
    expect(criterionSampleStatus(['C', 'C'])).toBe('validated');
  });

  it('non applicable sur toutes les pages : non applicable', () => {
    expect(criterionSampleStatus(['NA', 'NA', 'NA'])).toBe('not_applicable');
    expect(criterionSampleStatus(['NA'])).toBe('not_applicable');
  });
});

describe('computeConformityRate : audit incomplet (spec 5.5, §3.3)', () => {
  it('un critère non testé : pas de taux, nombre de critères non testés par page et au total', () => {
    const rate = computeConformityRate({
      criteria: CRITERIA,
      pages: [
        page('page-1', ['C', 'NC', null, 'NA', null]),
        page('page-2', ['C', 'C', 'C', 'C', 'C']),
        page('page-3', [null, 'NA', 'NA', 'NA', 'NA']),
      ],
    });
    expect(rate).toEqual({
      kind: 'incomplete',
      notTested: 3,
      pages: [
        { id: 'page-1', notTested: 2 },
        { id: 'page-2', notTested: 0 },
        { id: 'page-3', notTested: 1 },
      ],
    });
  });

  it('page vide : tous ses critères sont non testés', () => {
    const rate = computeConformityRate({
      criteria: ALL_CRITERIA,
      pages: [{ id: 'page-1', statuses: {} }],
    });
    expect(rate).toEqual({
      kind: 'incomplete',
      notTested: 106,
      pages: [{ id: 'page-1', notTested: 106 }],
    });
  });

  it('un seul critère non testé parmi 106 suffit', () => {
    const statuses = fullPage('page-1', 'C').statuses;
    delete statuses['13.12'];
    expect(
      computeConformityRate({ criteria: ALL_CRITERIA, pages: [{ id: 'page-1', statuses }] }),
    ).toEqual({
      kind: 'incomplete',
      notTested: 1,
      pages: [{ id: 'page-1', notTested: 1 }],
    });
  });

  it('statuts de critères hors de la liste ignorés : ils ne remplacent pas un critère manquant', () => {
    const rate = computeConformityRate({
      criteria: ['1.1', '1.2'],
      pages: [{ id: 'page-1', statuses: { '1.1': 'C', '?': 'NC', '99.9': 'C' } }],
    });
    expect(rate).toEqual({
      kind: 'incomplete',
      notTested: 1,
      pages: [{ id: 'page-1', notTested: 1 }],
    });
  });

  it('aucune page auditée : incomplet, rien à décider', () => {
    expect(computeConformityRate({ criteria: CRITERIA, pages: [] })).toEqual({
      kind: 'incomplete',
      notTested: 0,
      pages: [],
    });
  });
});

describe('computeConformityRate : taux global, des pages et moyen (spec 5.5, §3.3)', () => {
  // 1.1 validé partout ; 1.2 et 1.4 non conformes sur une page ; 1.3 et 1.5 non applicables partout ;
  // page-3 entièrement non applicable.
  const SAMPLE = [
    page('page-1', ['C', 'NC', 'NA', 'C', 'NA']),
    page('page-2', ['C', 'C', 'NA', 'NC', 'NA']),
    page('page-3', ['NA', 'NA', 'NA', 'NA', 'NA']),
  ];

  it('taux global : critères validés sur toutes les pages / critères applicables sur une page', () => {
    expect(complete(SAMPLE).global).toEqual({
      validated: 1,
      applicable: 3,
      value: 1 / 3,
      failed: 2,
      notApplicable: 2,
    });
  });

  it('taux de chaque page, dans l’ordre reçu : même formule sur ses statuts ; page tout NA : null', () => {
    expect(complete(SAMPLE).pages).toEqual([
      {
        id: 'page-1',
        rate: { validated: 2, applicable: 3, value: 2 / 3 },
        compliant: 2,
        failed: 1,
        notApplicable: 2,
      },
      {
        id: 'page-2',
        rate: { validated: 2, applicable: 3, value: 2 / 3 },
        compliant: 2,
        failed: 1,
        notApplicable: 2,
      },
      {
        id: 'page-3',
        rate: { validated: 0, applicable: 0, value: null },
        compliant: 0,
        failed: 0,
        notApplicable: 5,
      },
    ]);
  });

  it('taux moyen : moyenne des taux des pages, sans les pages entièrement non applicables', () => {
    // 2/3 et 2/3 ; la page-3 compterait 0 si elle n'était pas écartée.
    expect(complete(SAMPLE).average).toBe(2 / 3);
  });

  it('taux moyen de pages différentes', () => {
    const rate = complete([
      page('page-1', ['C', 'C', 'C', 'C', 'NC']),
      page('page-2', ['C', 'NC', 'NA', 'NA', 'NA']),
    ]);
    expect(rate.pages.map((p) => p.rate.value)).toEqual([4 / 5, 1 / 2]);
    expect(rate.average).toBe((4 / 5 + 1 / 2) / 2);
    // Global : 1.1 seul validé ; 1.2 et 1.5 non conformes ; 1.3 et 1.4 conformes sur la page-1.
    expect(rate.global).toMatchObject({ validated: 3, applicable: 5, failed: 2, notApplicable: 0 });
  });

  it('critère conforme sur une page et non applicable ailleurs : validé', () => {
    const rate = complete([
      page('page-1', ['C', 'NA', 'NA', 'NA', 'NA']),
      page('page-2', ['NA', 'NA', 'NA', 'NA', 'NA']),
    ]);
    expect(rate.global).toEqual({
      validated: 1,
      applicable: 1,
      value: 1,
      failed: 0,
      notApplicable: 4,
    });
  });

  it('tout est non applicable : taux, niveau et taux moyen sans objet', () => {
    const rate = complete([page('page-1', ['NA', 'NA', 'NA', 'NA', 'NA'])]);
    expect(rate).toEqual({
      kind: 'complete',
      global: { validated: 0, applicable: 0, value: null, failed: 0, notApplicable: 5 },
      level: null,
      pages: [
        {
          id: 'page-1',
          rate: { validated: 0, applicable: 0, value: null },
          compliant: 0,
          failed: 0,
          notApplicable: 5,
        },
      ],
      average: null,
    });
  });

  it('les 106 critères du référentiel : décomptes de l’échantillon', () => {
    const rate = complete(
      [
        fullPage('page-1', 'C', { '1.1': 'NC', '5.1': 'NA', '5.2': 'NA' }),
        fullPage('page-2', 'NA', { '3.2': 'NC', '8.1': 'C' }),
      ],
      ALL_CRITERIA,
    );
    // Applicables : 106 − 2 (5.1, 5.2) ; non validés : 1.1 et 3.2.
    expect(rate.global).toEqual({
      validated: 102,
      applicable: 104,
      value: 102 / 104,
      failed: 2,
      notApplicable: 2,
    });
    expect(rate.pages.map((p) => [p.compliant, p.failed, p.notApplicable])).toEqual([
      [103, 1, 2],
      [1, 1, 104],
    ]);
  });
});

describe('computeConformityRate : niveau de conformité (spec 5.5, §2.2 et §3.3)', () => {
  const levelOf = (statuses: FinalStatus[]) =>
    complete(
      [page('page-1', statuses, CRITERIA.slice(0, statuses.length))],
      CRITERIA.slice(0, statuses.length),
    ).level;

  it('tous les critères applicables validés : conformité totale', () => {
    expect(levelOf(['C', 'C', 'NA'])).toBe('totale');
    expect(complete([fullPage('page-1', 'C')], ALL_CRITERIA).level).toBe('totale');
  });

  it('105 critères sur 106 : partielle, jamais totale (fraction exacte, pas un arrondi)', () => {
    const rate = complete([fullPage('page-1', 'C', { '13.12': 'NC' })], ALL_CRITERIA);
    expect(rate.global).toMatchObject({ validated: 105, applicable: 106 });
    expect(rate.level).toBe('partielle');
  });

  it('exactement 50 % : partielle (seuil compris) ; en dessous : non conforme', () => {
    expect(levelOf(['C', 'NC'])).toBe('partielle');
    expect(levelOf(['C', 'C', 'NC', 'NC', 'NA'])).toBe('partielle');
    expect(levelOf(['C', 'NC', 'NC'])).toBe('non_conforme');
    expect(levelOf(['NC', 'NC'])).toBe('non_conforme');
  });

  it('niveau calculé sur le taux global, pas sur le taux moyen', () => {
    // Pages à 100 % et 50 % (moyenne 75 %) ; global : 2 validés sur 4 applicables.
    const rate = complete([
      page('page-1', ['C', 'C', 'C', 'NA', 'NA']),
      page('page-2', ['C', 'NC', 'NC', 'C', 'NA']),
    ]);
    expect(rate.average).toBe(0.75);
    expect(rate.global).toMatchObject({ validated: 2, applicable: 4 });
    expect(rate.level).toBe('partielle');
    // Pages à 100 % et 25 % (moyenne 62,5 %, partielle) ; global : 1 validé sur 4 applicables.
    const failing = complete([
      page('page-1', ['C', 'C', 'C', 'C', 'NA']),
      page('page-2', ['C', 'NC', 'NC', 'NC', 'NA']),
    ]);
    expect(failing.average).toBe((1 + 1 / 4) / 2);
    expect(failing.level).toBe('non_conforme');
  });
});
