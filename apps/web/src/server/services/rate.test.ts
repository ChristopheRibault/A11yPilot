import {
  computeConformityRate,
  loadRgaaReferential,
  type AuditReport,
  type AuditReportCriterion,
  type ConformityRate,
  type FinalStatus,
} from '@a11y-auditor/core/store';
import { describe, expect, it } from 'vitest';
import {
  CONFORMITY_LEVEL_LABELS,
  SAMPLE_STATUS_LABELS,
  formatRate,
  rateInputFrom,
  rateSummary,
  remainingLabel,
} from './rate.ts';

// Taux tel qu'affiché (spec 5.5, §3.5 et §6).

const referential = loadRgaaReferential('4.1.2');
const CRITERIA = referential.criteria.map((criterion) => criterion.id);
/** Espace insécable (avant « % »). */
const NBSP = String.fromCodePoint(0xa0);

describe('formatRate : une décimale, arrondi vers le bas (spec 5.5, §3.5)', () => {
  it.each([
    [0.8679, '86,7'],
    [85 / 98, '86,7'],
    [2 / 3, '66,6'],
    [0.99996, '99,9'],
    [105 / 106, '99'],
    [1, '100'],
    [0.5, '50'],
    [0, '0'],
    [0.29, '29'],
    [0.057, '5,7'],
  ])('%s → « %s % »', (value, expected) => {
    expect(formatRate(value)).toBe(`${expected}${NBSP}%`);
  });

  it('jamais 100 % sans conformité totale', () => {
    expect(formatRate(0.99999999)).toBe(`99,9${NBSP}%`);
  });
});

describe('libellés (spec 5.5, §3.5 et §5.2)', () => {
  it('niveaux de conformité', () => {
    expect(CONFORMITY_LEVEL_LABELS).toEqual({
      totale: 'Conformité totale',
      partielle: 'Conformité partielle',
      non_conforme: 'Non conforme',
    });
  });

  it('statut d’un critère sur l’échantillon', () => {
    expect(SAMPLE_STATUS_LABELS).toEqual({
      validated: 'Conforme',
      not_validated: 'Non conforme',
      not_tested: 'Non testé',
      not_applicable: 'Non applicable',
    });
  });

  it('critères restant à décider : singulier, pluriel', () => {
    expect(remainingLabel(37)).toBe('Il reste 37 critères à décider.');
    expect(remainingLabel(1)).toBe('Il reste 1 critère à décider.');
  });
});

/** Rapport de deux pages auditées et d'une page non auditable. */
function report(statuses: Record<string, Partial<Record<string, FinalStatus>>>): AuditReport {
  const criteria = (pageId: string): AuditReportCriterion[] =>
    CRITERIA.map((criterion) => ({
      criterion,
      finalStatus: statuses[pageId]?.[criterion] ?? null,
      comment: null,
      nonConformities: [],
      attachments: [],
    }));
  return {
    id: '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a',
    name: 'Médiathèque des Tilleuls',
    auditor: 'Camille',
    createdAt: '2026-12-14T09:00:00.000Z',
    finishedAt: null,
    status: 'review',
    rgaaVersion: '4.1.2',
    engine: { name: '@a11y-auditor/core', version: '0.0.0' },
    pages: [
      {
        id: 'page-1',
        planned: { url: 'https://exemple.fr/' },
        audited: true,
        finalUrl: 'https://exemple.fr/',
        title: 'Accueil',
        criteria: criteria('page-1'),
      },
      {
        id: 'page-2',
        planned: { url: 'https://exemple.fr/absente' },
        audited: false,
        error: { kind: 'http_status', status: 404, message: 'Réponse HTTP 404.' },
      },
      {
        id: 'page-3',
        planned: { url: 'https://exemple.fr/contact' },
        audited: true,
        finalUrl: 'https://exemple.fr/contact',
        title: null,
        criteria: criteria('page-3'),
      },
    ],
  };
}

describe('rateInputFrom : statuts finaux des pages auditées (spec 5.5, §6)', () => {
  it('critères du référentiel ; pages auditées seulement, dans l’ordre ; non testé absent', () => {
    const input = rateInputFrom(
      report({ 'page-1': { '1.1': 'NC', '1.2': 'C' }, 'page-3': { '13.12': 'NA' } }),
      CRITERIA,
    );
    expect(input).toEqual({
      criteria: CRITERIA,
      pages: [
        { id: 'page-1', statuses: { '1.1': 'NC', '1.2': 'C' } },
        { id: 'page-3', statuses: { '13.12': 'NA' } },
      ],
    });
  });
});

function completeRate(rate: ConformityRate) {
  if (rate.kind !== 'complete') throw new Error('taux complet attendu');
  return rate;
}

/** Tous les critères au même statut, sauf `overrides`. */
const all = (status: FinalStatus, overrides: Record<string, FinalStatus> = {}) => ({
  ...Object.fromEntries(CRITERIA.map((criterion) => [criterion, status])),
  ...overrides,
});

describe('rateSummary : synthèse d’un taux complet (spec 5.5, §5.2)', () => {
  it('taux global, niveau, taux moyen, décomptes de l’échantillon', () => {
    // 98 critères applicables (thématique 5 non applicable), 13 non conformes : 85 / 98.
    const tables = Object.fromEntries(
      CRITERIA.filter((c) => c.startsWith('5.')).map((c) => [c, 'NA' as const]),
    );
    const page1 = ['1.1', '1.2', '1.3', '3.1', '3.2', '3.3', '6.1', '6.2', '8.1', '8.2'];
    const page3 = ['1.1', '10.1', '11.1', '12.1'];
    const nc = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, 'NC' as const]));
    const rate = completeRate(
      computeConformityRate({
        criteria: CRITERIA,
        pages: [
          { id: 'page-1', statuses: all('C', { ...tables, ...nc(page1) }) },
          { id: 'page-3', statuses: all('C', { ...tables, ...nc(page3) }) },
        ],
      }),
    );
    expect(rateSummary(rate, '4.1.2')).toEqual({
      sentence: `86,7${NBSP}% des critères du RGAA version 4.1.2 sont respectés.`,
      globalLabel: `86,7${NBSP}%`,
      levelLabel: 'Conformité partielle',
      // (88/98 + 94/98) / 2 = 92,86 %.
      averageLabel: `Taux moyen de conformité des pages : 92,8${NBSP}%`,
      counts: { compliant: 85, failed: 13, notApplicable: 8 },
    });
  });

  it('conformité totale', () => {
    const rate = completeRate(
      computeConformityRate({ criteria: CRITERIA, pages: [{ id: 'page-1', statuses: all('C') }] }),
    );
    expect(rateSummary(rate, '4.1.2')).toMatchObject({
      globalLabel: `100${NBSP}%`,
      levelLabel: 'Conformité totale',
      averageLabel: `Taux moyen de conformité des pages : 100${NBSP}%`,
    });
  });

  it('tout est non applicable : pas de taux, ni niveau, ni taux moyen', () => {
    const rate = completeRate(
      computeConformityRate({ criteria: CRITERIA, pages: [{ id: 'page-1', statuses: all('NA') }] }),
    );
    expect(rateSummary(rate, '4.1.2')).toEqual({
      sentence: 'Tous les critères sont non applicables : pas de taux.',
      globalLabel: null,
      levelLabel: null,
      averageLabel: null,
      counts: { compliant: 0, failed: 0, notApplicable: 106 },
    });
  });
});
