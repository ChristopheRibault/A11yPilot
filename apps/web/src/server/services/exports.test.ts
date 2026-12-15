import {
  EMPTY_STATEMENT_FIELDS,
  createMemoryArtifactStore,
  loadRgaaReferential,
  openSqliteAuditRepository,
  type SampleAudit,
} from '@a11y-auditor/core/store';
import {
  largeSampleAudit,
  rateExampleStatuses,
  readOds,
  recordStatuses,
  reportInfoFixture,
  sampleAuditFixture,
  sampleAuditSubset,
  sheetOf,
} from '@a11y-auditor/core/testing/unit';
import { describe, expect, it, onTestFinished } from 'vitest';
import { testContext } from '../testing.ts';
import { AuditNotFoundError } from './audits.ts';
import { createAudit } from './drafts.ts';
import { getExportScreen, getGridFile, getReportFile } from './exports.ts';

// Exports d'un audit (spec 5.7, §4 et §6.1).

const referential = loadRgaaReferential('4.1.2');
const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
const UNKNOWN_ID = '00000000-0000-4000-8000-00000000ffff';

async function setup(audit: SampleAudit = sampleAuditFixture(referential)) {
  // 23 h 30 UTC : déjà le 15 décembre à Paris.
  const now = new Date('2026-12-14T23:30:00.000Z');
  const repository = openSqliteAuditRepository(':memory:', { now: () => now });
  onTestFinished(() => repository.close());
  const ctx = testContext(repository);
  await repository.saveAudit({
    id: AUDIT_ID,
    name: 'Médiathèque des Tilleuls',
    auditor: 'Camille',
    audit,
    info: reportInfoFixture(referential),
    artifacts: createMemoryArtifactStore(),
  });
  const finish = () => {
    recordStatuses(repository, AUDIT_ID, rateExampleStatuses(referential));
    repository.finishAudit(AUDIT_ID);
  };
  return { ctx, repository, finish };
}

const GRID_HREF = `/audits/${AUDIT_ID}/rapport/grille`;
const REPORT_HREF = `/audits/${AUDIT_ID}/rapport/telecharger`;

describe('getExportScreen', () => {
  it('audit terminé : grille proposée, sans remarque', async () => {
    const { ctx, finish } = await setup();
    finish();
    expect(getExportScreen(ctx, AUDIT_ID)).toEqual({
      gridHref: GRID_HREF,
      gridUnavailable: null,
      reportHref: REPORT_HREF,
      pendingNote: null,
    });
  });

  it('audit à relire : grille proposée, critères non décidés annoncés', async () => {
    const { ctx } = await setup();
    expect(getExportScreen(ctx, AUDIT_ID)).toEqual({
      gridHref: GRID_HREF,
      gridUnavailable: null,
      reportHref: REPORT_HREF,
      pendingNote:
        'L’audit n’est pas terminé : les critères sans décision sont marqués «\u00a0non testés\u00a0» et aucun taux n’est calculé.',
    });
  });

  it('21 pages : pas de lien, raison', async () => {
    const { ctx } = await setup(largeSampleAudit(referential, 21));
    expect(getExportScreen(ctx, AUDIT_ID)).toMatchObject({
      gridHref: null,
      reportHref: REPORT_HREF,
      gridUnavailable:
        'La grille officielle est prévue pour 20 pages au plus ; cet audit en compte 21.',
    });
  });

  it('aucune page auditée : pas de lien, raison', async () => {
    const { ctx } = await setup(sampleAuditSubset(referential, ['page-2']));
    expect(getExportScreen(ctx, AUDIT_ID)).toMatchObject({
      gridHref: null,
      reportHref: REPORT_HREF,
      gridUnavailable: 'Aucune page n’a pu être auditée : il n’y a pas de grille à remplir.',
    });
  });
});

describe('getGridFile', () => {
  it('audit terminé : nom du fichier, date de fin à Paris, statuts de l’auditeur', async () => {
    const { ctx, finish } = await setup();
    finish();
    const file = getGridFile(ctx, AUDIT_ID);
    expect(file?.name).toBe('grille-audit-mediatheque-des-tilleuls.ods');
    const sheets = readOds(file?.data ?? new Uint8Array());
    expect(sheetOf(sheets, 'Échantillon').cell('B3').text).toBe('15/12/2026');
    expect(sheetOf(sheets, 'P01').cell('D4').text).toBe('NC');
    expect(sheetOf(sheets, 'P03').cell('D5').text).toBe('C');
  });

  it('propositions de l’outil jamais reprises : sans décision, tout est NT, rien à apporter', async () => {
    const { ctx } = await setup();
    const sheet = sheetOf(readOds(getGridFile(ctx, AUDIT_ID)?.data ?? new Uint8Array()), 'P01');
    const rows = referential.criteria.map((_, i) => [
      sheet.cell(`D${i + 4}`).text,
      sheet.cell(`F${i + 4}`).text,
    ]);
    expect(new Set(rows.map((row) => row.join('|')))).toEqual(new Set(['NT|']));
  });

  it('nom du site saisi dans la déclaration', async () => {
    const { ctx, repository, finish } = await setup();
    finish();
    const siteOf = () =>
      sheetOf(readOds(getGridFile(ctx, AUDIT_ID)?.data ?? new Uint8Array()), 'Échantillon').cell(
        'B6',
      ).text;
    expect(siteOf()).toBe('exemple.fr');
    repository.saveStatement({
      auditId: AUDIT_ID,
      revision: 0,
      fields: { ...EMPTY_STATEMENT_FIELDS, siteName: 'Le site des Tilleuls' },
    });
    expect(siteOf()).toBe('Le site des Tilleuls');
  });

  it('21 pages : null', async () => {
    const { ctx } = await setup(largeSampleAudit(referential, 21));
    expect(getGridFile(ctx, AUDIT_ID)).toBeNull();
  });
});

describe('getReportFile', () => {
  it('nom, contenu et image de l’auditeur, lue dans ses fichiers', async () => {
    const { ctx, repository, finish } = await setup();
    const file = '3f2a1b0c-4d5e-4f60-8a7b-9c0d1e2f3a4b.png';
    const data = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    await ctx.attachmentFiles.write(AUDIT_ID, file, data);
    repository.addAttachment({
      auditId: AUDIT_ID,
      pageId: 'page-1',
      criterion: '1.1',
      file,
      mediaType: 'image/png',
      size: data.length,
      caption: 'Logo du bandeau.',
    });
    finish();
    const report = await getReportFile(ctx, AUDIT_ID);
    expect(report.name).toBe('rapport-audit-mediatheque-des-tilleuls.html');
    const html = new TextDecoder().decode(report.data);
    expect(html).toContain('Camille · RGAA 4.1.2 · terminé le 15 décembre 2026 à 00:30');
    expect(html).toContain('src="data:image/png;base64,iVBORw==" alt="Logo du bandeau."');
  });

  it('possible à 21 pages, et sans page auditée', async () => {
    for (const audit of [
      largeSampleAudit(referential, 21),
      sampleAuditSubset(referential, ['page-2']),
    ]) {
      const { ctx } = await setup(audit);
      expect((await getReportFile(ctx, AUDIT_ID)).data.length).toBeGreaterThan(1000);
    }
  });
});

describe('audit sans résultats', () => {
  it('inconnu ou brouillon : AuditNotFoundError', async () => {
    const { ctx } = await setup();
    const draft = createAudit(ctx, {
      name: 'Brouillon',
      auditor: '',
      noAi: true,
      pages: [{ url: 'https://exemple.fr/', label: '', type: 'autre' }],
    });
    if (!draft.ok) throw new Error('brouillon attendu');
    for (const id of [UNKNOWN_ID, draft.id]) {
      expect(() => getExportScreen(ctx, id)).toThrow(AuditNotFoundError);
      expect(() => getGridFile(ctx, id)).toThrow(AuditNotFoundError);
      await expect(getReportFile(ctx, id)).rejects.toThrow(AuditNotFoundError);
    }
  });
});
