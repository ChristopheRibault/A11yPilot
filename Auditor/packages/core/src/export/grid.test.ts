import { describe, expect, it } from 'vitest';
import { loadRgaaReferential } from '../referential/index.ts';
import type { AuditReport, AuditReportCriterion, NonConformity } from '../store/types.ts';
import { auditReportFixture, reportPageFixture, reportPagesFixture } from './export.fixture.ts';
import { GRID_CELL_MAX_LENGTH, gridFrom, type Grid } from './grid.ts';

// Contenu de la grille officielle (spec 5.7, §3 et §4).

const referential = loadRgaaReferential('4.1.2');
const options = { siteName: null, timeZone: 'Europe/Paris' };

function gridOf(report: AuditReport, siteName: string | null = null): Grid {
  const result = gridFrom(report, referential, { ...options, siteName });
  if (!result.ok) throw new Error(`grille attendue, refusée : ${result.reason}`);
  return result.grid;
}

const nc = (overrides: Partial<NonConformity> = {}): NonConformity => ({
  description: 'Logo sans alternative textuelle.',
  recommendation: null,
  impact: null,
  quickWin: false,
  source: 'axe/image-alt',
  ...overrides,
});

/** « Modifications à apporter » du 1.1, pour une saisie donnée. */
function changesOf(row: Partial<AuditReportCriterion>): string {
  const page = reportPageFixture(referential);
  page.criteria = page.criteria.map((item) =>
    item.criterion === '1.1' ? { ...item, finalStatus: 'NC', ...row } : item,
  );
  const grid = gridOf(auditReportFixture(referential, { pages: [page] }));
  return grid.pages[0]?.criteria[0]?.changes ?? 'critère absent';
}

const attachment = (id: number): AuditReportCriterion['attachments'][number] => ({
  id,
  pageId: 'page-1',
  criterion: '1.1',
  file: '0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d.png',
  mediaType: 'image/png',
  size: 10,
  caption: 'Logo du bandeau.',
  createdAt: '2026-12-14T10:00:00.000Z',
});

describe('gridFrom : en-tête (spec 5.7, §4.1)', () => {
  it('audit terminé : date de fin à Paris, auditeur, contexte, domaine de la première page', () => {
    expect(gridOf(auditReportFixture(referential))).toMatchObject({
      date: '15/12/2026',
      auditor: 'Camille',
      context: 'Médiathèque des Tilleuls, audit réalisé avec l’aide de A11Y Auditor 1.2.3',
      site: 'exemple.fr',
    });
  });

  it('nom du site de la déclaration, s’il est saisi', () => {
    const report = auditReportFixture(referential);
    expect(gridOf(report, 'Théâtre des Marronniers').site).toBe('Théâtre des Marronniers');
    expect(gridOf(report, '  ').site).toBe('exemple.fr');
  });

  it('audit à relire, sans nom ni auditeur : « Audit en cours », champs vides', () => {
    const report = auditReportFixture(referential, {
      status: 'review',
      finishedAt: null,
      name: null,
      auditor: null,
    });
    expect(gridOf(report)).toMatchObject({
      date: 'Audit en cours',
      auditor: '',
      context: 'Audit réalisé avec l’aide de A11Y Auditor 1.2.3',
    });
  });
});

describe('gridFrom : pages et statuts (spec 5.7, §4.2)', () => {
  it('pages dans l’ordre du plan : titre, adresse finale ; sans titre : « Page 3 »', () => {
    const pages = gridOf(auditReportFixture(referential)).pages;
    expect(pages.map(({ title, url }) => [title, url])).toEqual([
      ['Accueil', 'https://exemple.fr/'],
      ['Absente (non auditée)', 'https://exemple.fr/absente'],
      ['Page 3', 'https://exemple.fr/contact'],
    ]);
  });

  it('106 critères par page, dans l’ordre du référentiel', () => {
    const ids = referential.criteria.map((criterion) => criterion.id);
    for (const page of gridOf(auditReportFixture(referential)).pages) {
      expect(page.criteria.map((row) => row.criterion)).toEqual(ids);
    }
  });

  it('statut final repris ; non décidé : NT', () => {
    const decided: Record<string, AuditReportCriterion['finalStatus']> = {
      '1.1': 'C',
      '1.2': 'NC',
      '1.3': 'NA',
    };
    const page = reportPageFixture(referential, {}, (id) => decided[id] ?? null);
    const grid = gridOf(auditReportFixture(referential, { status: 'review', pages: [page] }));
    expect(grid.pages[0]?.criteria.slice(0, 5).map((row) => row.status)).toEqual([
      'C',
      'NC',
      'NA',
      'NT',
      'NT',
    ]);
  });

  it('page non auditable : tout en NA, aucune modification', () => {
    const page = gridOf(auditReportFixture(referential)).pages[1];
    expect(new Set(page?.criteria.map((row) => `${row.status}|${row.changes}`))).toEqual(
      new Set(['NA|']),
    );
  });
});

describe('gridFrom : « Modifications à apporter » (spec 5.7, §4.2)', () => {
  it('une non-conformité complète', () => {
    expect(
      changesOf({
        nonConformities: [
          nc({ recommendation: 'Ajouter un attribut alt.', impact: 'bloquant', quickWin: true }),
        ],
      }),
    ).toBe(
      'Logo sans alternative textuelle.\nRecommandation : Ajouter un attribut alt.\nImpact : Bloquant\nFacile à corriger',
    );
  });

  it('plusieurs non-conformités numérotées, puis le commentaire et les images', () => {
    expect(
      changesOf({
        nonConformities: [nc(), nc({ description: 'Bandeau annoncé.', impact: 'mineur' })],
        comment: 'Vu avec l’équipe.',
        attachments: [attachment(1), attachment(2)],
      }),
    ).toBe(
      [
        '1. Logo sans alternative textuelle.',
        '',
        '2. Bandeau annoncé.',
        'Impact : Mineur',
        '',
        'Commentaire : Vu avec l’équipe.',
        '',
        '2 images jointes au rapport d’audit.',
      ].join('\n'),
    );
  });

  it('une seule image : singulier ; rien de saisi : vide', () => {
    expect(changesOf({ attachments: [attachment(1)] })).toBe('1 image jointe au rapport d’audit.');
    expect(changesOf({})).toBe('');
  });

  it.each(['C', 'NA', null] as const)(
    'critère qui n’est pas non conforme (%s) : saisie restante non exportée',
    (finalStatus) => {
      expect(changesOf({ finalStatus, nonConformities: [nc()], comment: 'Ancien.' })).toBe('');
    },
  );

  it('texte trop long pour une cellule : coupé, et la cellule le dit', () => {
    const long = Array.from({ length: 20 }, () => nc({ description: 'x'.repeat(2000) }));
    const changes = changesOf({ nonConformities: long });
    expect(changes.length).toBeLessThanOrEqual(GRID_CELL_MAX_LENGTH);
    expect(changes).toMatch(/x\n\[…\] Texte coupé : la suite est dans le rapport d’audit\.$/);
  });
});

describe('gridFrom : refus (spec 5.7, §3 et §4.4)', () => {
  it.each(['draft', 'running', 'interrupted'] as const)('audit %s : sans résultats', (status) => {
    expect(gridFrom(auditReportFixture(referential, { status }), referential, options)).toEqual({
      ok: false,
      reason: 'no_results',
    });
  });

  it('20 pages : acceptées ; 21 : refusées', () => {
    const withPages = (count: number) =>
      gridFrom(
        auditReportFixture(referential, { pages: reportPagesFixture(referential, count) }),
        referential,
        options,
      );
    expect(withPages(20)).toMatchObject({ ok: true });
    expect(withPages(21)).toEqual({ ok: false, reason: 'too_many_pages' });
  });

  it('aucune page auditée : refusée (une grille entièrement NA serait trompeuse)', () => {
    const report = auditReportFixture(referential);
    const pages = report.pages.filter((page) => !page.audited);
    expect(gridFrom({ ...report, status: 'review', pages }, referential, options)).toEqual({
      ok: false,
      reason: 'no_audited_page',
    });
  });
});
