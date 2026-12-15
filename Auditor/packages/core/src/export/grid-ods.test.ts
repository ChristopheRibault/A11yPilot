import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { computeConformityRate, rateInputFrom } from '../rate/index.ts';
import { loadRgaaReferential, plainText } from '../referential/index.ts';
import type { AuditReport } from '../store/types.ts';
import { readOds, sheetOf, type OdsSheet } from '../test-support/ods.ts';
import { auditReportFixture, reportPagesFixture } from './export.fixture.ts';
import { GridTemplateError, gridToOds, loadGridTemplate } from './grid-ods.ts';
import { gridFrom, type Grid } from './grid.ts';
import { readZip, writeZip } from './zip.ts';

// Grille officielle remplie (spec 5.7, §4, §7 et §8).

const referential = loadRgaaReferential('4.1.2');
const DATA = new URL('./data/rgaa-4.1.2/', import.meta.url);
const EXPECTED_SHA256 = 'ba0c5be8baac1722a697fcd614310ef2c65f0f026b383e46f63ff1d563552260';
const fileOf = (name: string) => readFileSync(fileURLToPath(new URL(name, DATA)));

/** Lignes des critères dans une feuille de page : 1.1 en ligne 4, 13.12 en ligne 109. */
const FIRST_ROW = 4;
const rowOf = (criterion: string): number =>
  FIRST_ROW + referential.criteria.findIndex(({ id }) => id === criterion);
const PAGE_SHEETS = Array.from({ length: 20 }, (_, i) => `P${String(i + 1).padStart(2, '0')}`);

function gridOf(report: AuditReport = auditReportFixture(referential)): Grid {
  const result = gridFrom(report, referential, { siteName: null, timeZone: 'Europe/Paris' });
  if (!result.ok) throw new Error(`grille attendue, refusée : ${result.reason}`);
  return result.grid;
}

const statusesOf = (sheet: OdsSheet): string[] =>
  referential.criteria.map((_, index) => sheet.cell(`D${FIRST_ROW + index}`).text);

describe('modèle officiel embarqué', () => {
  it('a l’empreinte consignée dans SOURCE.md (aucune modification)', () => {
    expect(createHash('sha256').update(fileOf('grille.ods')).digest('hex')).toBe(EXPECTED_SHA256);
    expect(fileOf('SOURCE.md').toString('utf8')).toContain(EXPECTED_SHA256);
  });

  it('loadGridTemplate rend ce fichier', () => {
    expect(Buffer.from(loadGridTemplate()).equals(fileOf('grille.ods'))).toBe(true);
  });

  it('mêmes critères que le référentiel, dans le même ordre', () => {
    const criteria = sheetOf(readOds(loadGridTemplate()), 'Critères');
    const rows = referential.criteria.map((_, index) => criteria.cell(`B${index + 3}`).text);
    expect(rows).toEqual(referential.criteria.map(({ id }) => id));
    expect(plainText(referential.get('2.1').title)).toContain('Chaque cadre a-t-il un titre');
    expect(criteria.cell('C12').text).toBe('Chaque cadre a-t-il un titre de cadre\u2009?');
  });
});

describe('gridToOds : feuille Échantillon (spec 5.7, §4.1)', () => {
  it('en-tête, pages de l’audit, feuilles inutilisées', () => {
    const sample = sheetOf(readOds(gridToOds(gridOf())), 'Échantillon');
    expect(['B3', 'B4', 'B5', 'B6'].map((address) => sample.cell(address).text)).toEqual([
      '15/12/2026',
      'Camille',
      'Médiathèque des Tilleuls, audit réalisé avec l’aide de A11Y Auditor 1.2.3',
      'exemple.fr',
    ]);
    const row = (n: number) => ['A', 'B', 'C'].map((column) => sample.cell(`${column}${n}`).text);
    expect(row(8)).toEqual(['N° page', 'Titre de la page', 'URL']);
    expect(row(9)).toEqual(['P01', 'Accueil', 'https://exemple.fr/']);
    expect(row(10)).toEqual(['P02', 'Absente (non auditée)', 'https://exemple.fr/absente']);
    expect(row(11)).toEqual(['P03', 'Page 3', 'https://exemple.fr/contact']);
    for (let n = 12; n <= 28; n++) expect(row(n)).toEqual(['', 'Feuille inutilisée', '']);
  });

  it('aucune valeur d’exemple du modèle ne reste', () => {
    const content = readZip(gridToOds(gridOf())).find((entry) => entry.name === 'content.xml');
    const xml = new TextDecoder().decode(content?.data);
    for (const example of [
      'www.site.fr',
      'Visite initiale',
      'jj/mm/aaaa',
      'Nom du site',
      'Prénom Nom',
    ]) {
      expect(xml, example).not.toContain(example);
    }
  });
});

describe('gridToOds : feuilles des pages (spec 5.7, §4.2)', () => {
  it('chaque statut dans la bonne feuille et la bonne ligne', () => {
    const grid = gridOf();
    const sheets = readOds(gridToOds(grid));
    grid.pages.forEach((page, index) => {
      const sheet = sheetOf(sheets, PAGE_SHEETS[index] ?? '');
      expect(statusesOf(sheet)).toEqual(page.criteria.map((row) => row.status));
    });
    // Contrôle indépendant de la boucle : 10.1 non conforme sur la page 3 seulement.
    expect(sheetOf(sheets, 'P03').cell(`B${rowOf('10.1')}`).text).toBe('10.1');
    expect(sheetOf(sheets, 'P03').cell(`D${rowOf('10.1')}`).text).toBe('NC');
    expect(sheetOf(sheets, 'P01').cell(`D${rowOf('10.1')}`).text).toBe('C');
  });

  it('feuilles inutilisées entièrement en NA ; dérogation toujours N', () => {
    const sheets = readOds(gridToOds(gridOf()));
    for (const name of PAGE_SHEETS.slice(3)) {
      expect(new Set(statusesOf(sheetOf(sheets, name))), name).toEqual(new Set(['NA']));
    }
    for (const name of PAGE_SHEETS) {
      const sheet = sheetOf(sheets, name);
      const derogations = referential.criteria.map((_, i) => sheet.cell(`E${FIRST_ROW + i}`).text);
      expect(new Set(derogations), name).toEqual(new Set(['N']));
    }
  });

  it('modifications dans la colonne F, une ligne par paragraphe ; commentaires de dérogation vides', () => {
    const grid = gridOf();
    const row = grid.pages[2]?.criteria.find(({ criterion }) => criterion === '13.12');
    if (row === undefined) throw new Error('critère attendu');
    row.status = 'NC';
    row.changes = '1. Un.\n\n2. Deux.';
    const sheet = sheetOf(readOds(gridToOds(grid)), 'P03');
    expect(sheet.cell('D109').text).toBe('NC');
    expect(sheet.cell('F109').text).toBe('1. Un.\n\n2. Deux.');
    expect(sheet.cell('G109').text).toBe('');
    expect(sheet.cell('F108').text).toBe('');
  });

  it('20 pages : toutes les feuilles servent', () => {
    const report = auditReportFixture(referential, { pages: reportPagesFixture(referential, 20) });
    const sheets = readOds(gridToOds(gridOf(report)));
    expect(sheetOf(sheets, 'Échantillon').cell('B28').text).toBe('Titre 20');
    expect(new Set(statusesOf(sheetOf(sheets, 'P20')))).toEqual(new Set(['C']));
  });
});

describe('gridToOds : textes hostiles (spec 5.7, §3, règle 4)', () => {
  it.each([
    ['=HYPERLINK("https://exemple.com";"ici")'],
    ['+1+1'],
    ['</text:p></table:table-cell><table:table-cell table:formula="of:=1+1"/>'],
    ['a & b < c > d "e" \'f\''],
    ["$& $1 $` $'"],
    ['    retrait de quatre espaces  puis deux'],
    ['emoji 🎯 et « crème »'],
  ])('%s : texte exact, jamais une formule', (value) => {
    const grid = gridOf();
    const page = grid.pages[0];
    const row = page?.criteria[0];
    if (page === undefined || row === undefined) throw new Error('page attendue');
    grid.auditor = value;
    page.title = value;
    row.changes = value;
    const sheets = readOds(gridToOds(grid));
    for (const [sheet, address] of [
      ['Échantillon', 'B4'],
      ['Échantillon', 'B9'],
      ['P01', 'F4'],
    ] as const) {
      expect(sheetOf(sheets, sheet).cell(address)).toEqual({
        text: value,
        formula: null,
        hasValue: true,
        valueType: 'string',
      });
    }
    expect(sheetOf(sheets, 'P01').cell('D5').text).toBe('NC');
  });

  it('caractères interdits en XML retirés', () => {
    const grid = { ...gridOf(), auditor: 'Cam\u0000il\u000ble￾\ud800' };
    expect(sheetOf(readOds(gridToOds(grid)), 'Échantillon').cell('B4').text).toBe('Camille');
  });
});

describe('gridToOds : formules (spec 5.7, §4.3)', () => {
  const template = () => readOds(loadGridTemplate());

  it('toutes les formules du modèle sont intactes, aucune ajoutée', () => {
    const formulas = (sheets: Map<string, OdsSheet>) =>
      [...sheets].map(([name, sheet]) => [
        name,
        [...sheet.formulas()].map(([address, cell]) => `${address} ${cell.formula ?? ''}`),
      ]);
    expect(formulas(readOds(gridToOds(gridOf())))).toEqual(formulas(template()));
  });

  it('anciens résultats retirés là où ils dépendent de l’audit', () => {
    const sheets = readOds(gridToOds(gridOf()));
    const stale = (name: string, only: (address: string) => boolean = () => true) =>
      [...sheetOf(sheets, name).formulas()]
        .filter(([address, cell]) => only(address) && (cell.hasValue || cell.text !== ''))
        .map(([address]) => `${name}.${address}`);
    expect(stale('BaseDeCalcul')).toEqual([]);
    expect(stale('Synthèse')).toEqual([]);
    expect(stale("Mode_d'emploi")).toEqual([]);
    for (const name of PAGE_SHEETS) expect(stale(name, (a) => a === 'A2')).toEqual([]);
  });

  it('intitulés des critères toujours lisibles sans recalcul', () => {
    const sheet = sheetOf(readOds(gridToOds(gridOf())), 'P01');
    expect(sheet.cell('B4').text).toBe('1.1');
    expect(sheet.cell('C13').text).toBe('Chaque cadre a-t-il un titre de cadre\u2009?');
  });

  it('les règles de calcul du modèle redonnent les taux de la 5.5', () => {
    const report = auditReportFixture(referential);
    const sheets = readOds(gridToOds(gridOf(report)));
    const pages = PAGE_SHEETS.map((name) => statusesOf(sheetOf(sheets, name)));
    expect(pages.flat()).not.toContain('NT');
    const rateOf = (statuses: string[]) => {
      const passed = statuses.filter((status) => status === 'C').length;
      const failed = statuses.filter((status) => status === 'NC').length;
      return passed + failed === 0 ? null : passed / (passed + failed);
    };
    // BaseDeCalcul, colonne AB : NC sur une page, sinon C sur une page, sinon NT, sinon NA.
    const global = referential.criteria.map((_, index) => {
      const row = pages.map((page) => page[index]);
      return ['NC', 'C', 'NT', 'NA'].find((status) => row.includes(status)) ?? '';
    });
    const perPage = pages.map(rateOf).filter((rate) => rate !== null);
    const rate = computeConformityRate(
      rateInputFrom(
        report,
        referential.criteria.map(({ id }) => id),
      ),
    );
    if (rate.kind !== 'complete') throw new Error('taux attendu');
    expect(rateOf(global)).toBeCloseTo(rate.global.value ?? Number.NaN, 10);
    expect(perPage).toHaveLength(2);
    expect(perPage.reduce((sum, value) => sum + value, 0) / 2).toBeCloseTo(
      rate.average ?? Number.NaN,
      10,
    );
  });
});

describe('gridToOds : fichier (spec 5.7, §7)', () => {
  it('seul content.xml change ; `mimetype` reste en premier, non compressé', () => {
    const before = readZip(loadGridTemplate());
    const after = readZip(gridToOds(gridOf()));
    expect(after.map(({ name, compressed }) => [name, compressed])).toEqual(
      before.map(({ name, compressed }) => [name, compressed]),
    );
    const changed = after.filter(
      (entry, index) => !Buffer.from(entry.data).equals(before[index]?.data ?? new Uint8Array()),
    );
    expect(changed.map((entry) => entry.name)).toEqual(['content.xml']);
  });

  it('le modèle embarqué n’est pas modifié par un remplissage', () => {
    gridToOds(gridOf());
    expect(createHash('sha256').update(loadGridTemplate()).digest('hex')).toBe(EXPECTED_SHA256);
  });

  it.each([
    ['feuille absente', (xml: string) => xml.replace('table:name="P07"', 'table:name="Autre"')],
    ['statut de moins', (xml: string) => xml.replace('table:content-validation-name="val1"', '')],
    ['valeur d’exemple déplacée', (xml: string) => xml.replace('<text:p>jj/mm/aaaa</text:p>', '')],
  ])('modèle inattendu (%s) : GridTemplateError', (_, alter) => {
    const entries = readZip(loadGridTemplate()).map((entry) =>
      entry.name === 'content.xml'
        ? { ...entry, data: new TextEncoder().encode(alter(new TextDecoder().decode(entry.data))) }
        : entry,
    );
    expect(() => gridToOds(gridOf(), writeZip(entries))).toThrow(GridTemplateError);
  });
});
