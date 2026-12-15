import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, onTestFinished } from 'vitest';
import { loadRgaaReferential } from '../referential/index.ts';
import { buildSampleJsonReport } from '../report/index.ts';
import { reportInfoFixture, sampleAuditFixture } from './sample-audit.fixture.ts';
import {
  AuditIncompleteError,
  EMPTY_STATEMENT_FIELDS,
  StoreOpenError,
  openSqliteAuditRepository,
  type AuditRepository,
  type AuditRun,
  type Attachment,
  type AuditStatus,
  type DecisionRecord,
  type FinalStatus,
  type FinalVerdict,
  type NonConformity,
  type StoredAuditSummary,
} from './index.ts';
import type { AuditPlan } from '../sample/index.ts';

/**
 * Base enregistrée par l'outil en version 1 du schéma (étape 4.3) : audit « Essai » avec deux
 * décisions, audit sans nom ni IA ; et ce que la version 1 rendait pour elle (résumés, rapports JSON,
 * journal des décisions).
 */
const FIXTURE_DB = fileURLToPath(new URL('./__fixtures__/audits-v1.db', import.meta.url));
const FIXTURE_EXPECTED = fileURLToPath(
  new URL('./__fixtures__/audits-v1.expected.json', import.meta.url),
);

const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
const OTHER_ID = '0b7e2a4c-8d1f-4e3a-b5c6-7d8e9f0a1b2c';

const referential = loadRgaaReferential('4.1.2');
const info = reportInfoFixture(referential);

interface ExpectedV1 {
  summaries: Omit<StoredAuditSummary, 'auditor' | 'finishedAt'>[];
  reports: Record<string, unknown>;
  decisions: Omit<DecisionRecord, 'origin'>[];
}

/** Copie de la base version 1 dans un dossier temporaire (la fixture n'est jamais modifiée). */
async function v1Copy(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'a11y-migration-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'audits.db');
  await copyFile(FIXTURE_DB, file);
  return file;
}

function open(file: string): AuditRepository {
  const repository = openSqliteAuditRepository(file);
  onTestFinished(() => repository.close());
  return repository;
}

/** Résumés d'avant la version 5 : sans date de fin d'audit (spec 5.5, §4.2), donc `null` après migration. */
const withFinishedAt = (summaries: readonly Omit<StoredAuditSummary, 'finishedAt'>[]) =>
  summaries.map((summary) => ({ ...summary, finishedAt: null }));

function raw(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  onTestFinished(() => db.close());
  return db;
}

describe('migration de la base : version 1 → 2 (spec 5.2, §4.1)', () => {
  it('la fixture est bien une base version 1', async () => {
    const db = raw(await v1Copy());
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 1 });
  });

  it('ouverture : dernière version (6 depuis la 5.6), table audit_run, clés étrangères cohérentes', async () => {
    const file = await v1Copy();
    openSqliteAuditRepository(file).close();
    const db = raw(file);
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 6 });
    expect(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'audit_run'")
        .get(),
    ).toEqual({ name: 'audit_run' });
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(db.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
  });

  it('données identiques : résumés (auditeur absent), rapports JSON, journal des décisions', async () => {
    const expected = JSON.parse(await readFile(FIXTURE_EXPECTED, 'utf8')) as ExpectedV1;
    const repository = open(await v1Copy());
    expect(repository.listAudits()).toEqual(
      // Date de fin ajoutée en version 5 (spec 5.5, §4.2) : aucun audit n'a été terminé.
      expected.summaries.map((summary) => ({ ...summary, auditor: null, finishedAt: null })),
    );
    for (const id of [AUDIT_ID, OTHER_ID]) {
      const audit = repository.getAudit(id);
      if (audit === null) throw new Error(`audit ${id} absent`);
      expect(JSON.parse(JSON.stringify(buildSampleJsonReport(audit, info)))).toEqual(
        expected.reports[id],
      );
    }
    // Origine ajoutée en version 3 (spec 5.3, §4.3) : les décisions d'avant sont manuelles.
    expect(repository.listDecisions(AUDIT_ID)).toEqual(
      expected.decisions.map((decision) => ({ ...decision, origin: 'manual' })),
    );
  });

  it('plan reconstruit depuis les pages ; IA permise si elle a été utilisée ; état à relire', async () => {
    const repository = open(await v1Copy());
    const plan = sampleAuditFixture(referential).plan;
    // Plan exact : ni libellé ni type `null` pour une page qui n'en avait pas.
    expect(repository.getAudit(AUDIT_ID)?.plan).toEqual(plan);
    expect(repository.getAudit(OTHER_ID)?.plan).toEqual(plan);
    expect(repository.getAudit(AUDIT_ID)).toMatchObject({
      useAi: true,
      auditor: null,
      status: 'review',
    });
    expect(repository.getAudit(OTHER_ID)).toMatchObject({ useAi: false });
    expect(repository.getRun(AUDIT_ID)).toBeNull();
  });

  it('base migrée : les décisions et les lancements fonctionnent', async () => {
    const repository = open(await v1Copy());
    repository.recordDecision({ auditId: AUDIT_ID, pageId: 'page-1', criterion: '1.2', to: 'NA' });
    expect(repository.listAudits().find((s) => s.id === AUDIT_ID)?.decidedCount).toBe(3);
    repository.createDraft({
      id: '1d2e3f4a-5b6c-4d7e-8f90-a1b2c3d4e5f6',
      name: 'Après migration',
      plan: { pages: [{ url: 'https://exemple.fr/' }] },
      useAi: false,
      info,
    });
    expect(repository.listAudits()).toHaveLength(3);
  });

  it('base version 1 incohérente (page sans audit) : migration refusée, base en version 1', async () => {
    const file = await v1Copy();
    const editor = new DatabaseSync(file);
    editor.exec('PRAGMA foreign_keys = OFF');
    editor.exec(
      "UPDATE page SET audit_id = 'audit-absent' WHERE rowid = (SELECT min(rowid) FROM page)",
    );
    editor.close();
    expect(() => openSqliteAuditRepository(file)).toThrow(StoreOpenError);
    expect(raw(file).prepare('PRAGMA user_version').get()).toEqual({ user_version: 1 });
  });

  it('échec au milieu de la migration : base intacte, toujours en version 1', async () => {
    const file = await v1Copy();
    // Objet qui gêne la migration : la table des lancements existe déjà, avec un autre schéma.
    const blocker = new DatabaseSync(file);
    blocker.exec('CREATE TABLE audit_run (x INTEGER)');
    blocker.close();
    expect(() => openSqliteAuditRepository(file)).toThrow(StoreOpenError);
    const db = raw(file);
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 1 });
    expect(db.prepare('SELECT count(*) AS n FROM audit').get()).toEqual({ n: 2 });
    expect(db.prepare("SELECT sql FROM sqlite_master WHERE name = 'audit'").get()?.['sql']).toMatch(
      /CHECK \(status IN \('review', 'done'\)\)/,
    );
  });
});

/**
 * Base enregistrée par l'outil en version 2 du schéma (étape 5.2, avant tout changement de la 5.3) :
 * audit de la CLI avec deux décisions (Camille), audit de l'application lancé puis terminé, audit
 * interrompu, brouillon ; et ce que la version 2 en rendait.
 */
const V2_DB = fileURLToPath(new URL('./__fixtures__/audits-v2.db', import.meta.url));
const V2_EXPECTED = fileURLToPath(
  new URL('./__fixtures__/audits-v2.expected.json', import.meta.url),
);
const V2_CLI_ID = AUDIT_ID;
const V2_APP_ID = '2b3c4d5e-6f70-4812-9a3b-4c5d6e7f8091';

interface ExpectedV2 {
  summaries: Omit<StoredAuditSummary, 'finishedAt'>[];
  reports: Record<string, unknown>;
  audits: Record<
    string,
    {
      name: string | null;
      auditor: string | null;
      status: AuditStatus;
      useAi: boolean;
      plan: AuditPlan;
      finalStatuses: Record<string, FinalVerdict>[];
    }
  >;
  runs: Record<string, AuditRun | null>;
  decisions: Omit<DecisionRecord, 'origin'>[];
}

async function v2Copy(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'a11y-migration-v2-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'audits.db');
  await copyFile(V2_DB, file);
  return file;
}

const readExpectedV2 = async () => JSON.parse(await readFile(V2_EXPECTED, 'utf8')) as ExpectedV2;

describe('migration de la base : version 2 → 3 (spec 5.3, §4.4)', () => {
  it('la fixture est bien une base version 2', async () => {
    const db = raw(await v2Copy());
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 2 });
  });

  it('ouverture : dernière version (6 depuis la 5.6), table non_conformity, colonnes ajoutées, clés étrangères cohérentes', async () => {
    const file = await v2Copy();
    openSqliteAuditRepository(file).close();
    const db = raw(file);
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 6 });
    const columns = (table: string) =>
      db
        .prepare(`SELECT name FROM pragma_table_info('${table}')`)
        .all()
        .map((row) => row['name']);
    expect(columns('non_conformity')).toEqual(
      expect.arrayContaining([
        'verdict_rowid',
        'position',
        'description',
        'recommendation',
        'impact',
        'quick_win',
        'source',
      ]),
    );
    expect(columns('criterion_verdict')).toEqual(
      expect.arrayContaining(['comment', 'revision', 'updated_at']),
    );
    expect(columns('decision')).toContain('origin');
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(db.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
  });

  it('données identiques : résumés, rapports JSON, audits, lancements, journal (origine manuelle)', async () => {
    const expected = await readExpectedV2();
    const repository = open(await v2Copy());
    expect(repository.listAudits()).toEqual(withFinishedAt(expected.summaries));
    for (const [id, report] of Object.entries(expected.reports)) {
      const audit = repository.getAudit(id);
      if (audit === null) throw new Error(`audit ${id} absent`);
      expect(JSON.parse(JSON.stringify(buildSampleJsonReport(audit, info)))).toEqual(report);
    }
    for (const [id, summary] of Object.entries(expected.audits)) {
      const audit = repository.getAudit(id);
      expect(audit).toMatchObject({
        name: summary.name,
        auditor: summary.auditor,
        status: summary.status,
        useAi: summary.useAi,
        plan: summary.plan,
      });
      expect(audit?.pages.map((page) => page.finalStatuses)).toEqual(summary.finalStatuses);
      expect(repository.getRun(id)).toEqual(expected.runs[id]);
    }
    expect(repository.listDecisions(V2_CLI_ID)).toEqual(
      expected.decisions.map((decision) => ({ ...decision, origin: 'manual' })),
    );
  });

  it('saisie après migration : critère décidé avant, révision 0, sans commentaire ni non-conformité', async () => {
    const repository = open(await v2Copy());
    expect(repository.getCriterionReview(V2_CLI_ID, 'page-1', '1.1')).toMatchObject({
      finalStatus: 'NC',
      comment: null,
      nonConformities: [],
      revision: 0,
      updatedAt: null,
    });
    const saved = repository.saveReview({
      auditId: V2_APP_ID,
      pageId: 'page-1',
      criterion: '1.1',
      revision: 0,
      status: 'NC',
      origin: 'proposal',
      comment: null,
      nonConformities: [
        {
          description: 'Logo sans alternative.',
          recommendation: null,
          impact: 'bloquant',
          quickWin: true,
          source: 'axe/image-alt',
        },
      ],
    });
    expect(saved.decision).toMatchObject({ author: 'Sami', origin: 'proposal' });
    expect(repository.getPageReview(V2_APP_ID, 'page-1')?.decidedCount).toBe(1);
  });

  it('échec au milieu de la migration : base intacte, toujours en version 2', async () => {
    const file = await v2Copy();
    // Objet qui gêne la migration : la table des non-conformités existe déjà, avec un autre schéma.
    const blocker = new DatabaseSync(file);
    blocker.exec('CREATE TABLE non_conformity (x INTEGER)');
    blocker.close();
    expect(() => openSqliteAuditRepository(file)).toThrow(StoreOpenError);
    const db = raw(file);
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 2 });
    expect(db.prepare("SELECT name FROM pragma_table_info('decision')").all()).not.toContainEqual({
      name: 'origin',
    });
    expect(db.prepare('SELECT count(*) AS n FROM audit').get()).toEqual({ n: 4 });
  });
});

/**
 * Base enregistrée par l'outil en version 3 du schéma (étape 5.3, avant tout changement de la 5.4) :
 * mêmes audits que la base version 2, plus deux saisies de Sami sur l'audit de l'application
 * (1.1 non conforme avec deux non-conformités et un commentaire ; 8.1 non testé avec un commentaire).
 */
const V3_DB = fileURLToPath(new URL('./__fixtures__/audits-v3.db', import.meta.url));
const V3_EXPECTED = fileURLToPath(
  new URL('./__fixtures__/audits-v3.expected.json', import.meta.url),
);

interface ExpectedV3 extends Omit<ExpectedV2, 'decisions'> {
  decisions: DecisionRecord[];
  appDecisions: DecisionRecord[];
  reviews: Record<
    string,
    {
      comment: string | null;
      nonConformities: NonConformity[];
      revision: number;
      updatedAt: string | null;
      finalStatus: FinalStatus | null;
    }
  >;
}

async function v3Copy(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'a11y-migration-v3-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'audits.db');
  await copyFile(V3_DB, file);
  return file;
}

const readExpectedV3 = async () => JSON.parse(await readFile(V3_EXPECTED, 'utf8')) as ExpectedV3;

describe('migration de la base : version 3 → 4 (spec 5.4, §6.2)', () => {
  it('la fixture est bien une base version 3', async () => {
    const db = raw(await v3Copy());
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 3 });
  });

  it('ouverture : dernière version (6 depuis la 5.6), table attachment, clés étrangères cohérentes', async () => {
    const file = await v3Copy();
    openSqliteAuditRepository(file).close();
    const db = raw(file);
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 6 });
    expect(
      db
        .prepare("SELECT name FROM pragma_table_info('attachment')")
        .all()
        .map((row) => row['name']),
    ).toEqual(
      expect.arrayContaining([
        'verdict_rowid',
        'file',
        'media_type',
        'size',
        'caption',
        'created_at',
      ]),
    );
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(db.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
  });

  it('données identiques : résumés, rapports JSON, audits, lancements, journaux, saisies', async () => {
    const expected = await readExpectedV3();
    const repository = open(await v3Copy());
    expect(repository.listAudits()).toEqual(withFinishedAt(expected.summaries));
    for (const [id, report] of Object.entries(expected.reports)) {
      const audit = repository.getAudit(id);
      if (audit === null) throw new Error(`audit ${id} absent`);
      expect(JSON.parse(JSON.stringify(buildSampleJsonReport(audit, info)))).toEqual(report);
    }
    for (const [id, summary] of Object.entries(expected.audits)) {
      expect(repository.getAudit(id)).toMatchObject({
        name: summary.name,
        auditor: summary.auditor,
        status: summary.status,
        useAi: summary.useAi,
        plan: summary.plan,
      });
      expect(repository.getRun(id)).toEqual(expected.runs[id]);
    }
    expect(repository.listDecisions(V2_CLI_ID)).toEqual(expected.decisions);
    expect(repository.listDecisions(V2_APP_ID)).toEqual(expected.appDecisions);
    for (const [key, review] of Object.entries(expected.reviews)) {
      const [pageId = '', criterion = ''] = key.split('/');
      expect(repository.getCriterionReview(V2_APP_ID, pageId, criterion)).toMatchObject({
        ...review,
        attachments: [],
      });
    }
  });

  it('images après migration : aucune, puis ajout possible sur l’audit de l’application', async () => {
    const repository = open(await v3Copy());
    expect(repository.listAttachments(V2_APP_ID, 'page-1', '1.1')).toEqual([]);
    const added = repository.addAttachment({
      auditId: V2_APP_ID,
      pageId: 'page-1',
      criterion: '1.1',
      file: '3f2a1b0c-4d5e-4f60-8a7b-9c0d1e2f3a4b.png',
      mediaType: 'image/png',
      size: 1234,
      caption: 'Logo du bandeau, sans alternative.',
    });
    expect(repository.listAttachments(V2_APP_ID, 'page-1', '1.1')).toEqual([added]);
    expect(
      repository.getPageReview(V2_APP_ID, 'page-1')?.criteria.find((r) => r.criterion === '1.1'),
    ).toMatchObject({ attachmentCount: 1, nonConformityCount: 2 });
  });

  it('échec au milieu de la migration : base intacte, toujours en version 3', async () => {
    const file = await v3Copy();
    // Objet qui gêne la migration : la table des images existe déjà, avec un autre schéma.
    const blocker = new DatabaseSync(file);
    blocker.exec('CREATE TABLE attachment (x INTEGER)');
    blocker.close();
    expect(() => openSqliteAuditRepository(file)).toThrow(StoreOpenError);
    const db = raw(file);
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 3 });
    expect(db.prepare("SELECT name FROM pragma_table_info('attachment')").all()).toEqual([
      { name: 'x' },
    ]);
    expect(db.prepare('SELECT count(*) AS n FROM non_conformity').get()).toEqual({ n: 2 });
  });
});

/**
 * Base enregistrée par l'outil en version 4 du schéma (étape 5.4, avant tout changement de la 5.5) :
 * mêmes audits que la base version 3, plus une image de Sami sur le 1.1 de la page-1 de l'audit de
 * l'application.
 */
const V4_DB = fileURLToPath(new URL('./__fixtures__/audits-v4.db', import.meta.url));
const V4_EXPECTED = fileURLToPath(
  new URL('./__fixtures__/audits-v4.expected.json', import.meta.url),
);

interface ExpectedV4 extends Omit<ExpectedV3, 'reviews'> {
  reviews: Record<string, ExpectedV3['reviews'][string] & { attachments: Attachment[] }>;
}

async function v4Copy(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'a11y-migration-v4-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'audits.db');
  await copyFile(V4_DB, file);
  return file;
}

const readExpectedV4 = async () => JSON.parse(await readFile(V4_EXPECTED, 'utf8')) as ExpectedV4;

describe('migration de la base : version 4 → 5 (spec 5.5, §4.2)', () => {
  it('la fixture est bien une base version 4', async () => {
    const db = raw(await v4Copy());
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 4 });
  });

  it('ouverture : dernière version (6 depuis la 5.6), colonne audit.finished_at vide, clés étrangères cohérentes', async () => {
    const file = await v4Copy();
    openSqliteAuditRepository(file).close();
    const db = raw(file);
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 6 });
    expect(
      db
        .prepare("SELECT name FROM pragma_table_info('audit')")
        .all()
        .map((row) => row['name']),
    ).toContain('finished_at');
    expect(db.prepare('SELECT DISTINCT finished_at FROM audit').all()).toEqual([
      { finished_at: null },
    ]);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(db.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
  });

  it('données identiques : résumés (sans date de fin), rapports JSON, audits, lancements, journaux, saisies, images', async () => {
    const expected = await readExpectedV4();
    const repository = open(await v4Copy());
    expect(repository.listAudits()).toEqual(withFinishedAt(expected.summaries));
    for (const [id, report] of Object.entries(expected.reports)) {
      const audit = repository.getAudit(id);
      if (audit === null) throw new Error(`audit ${id} absent`);
      expect(JSON.parse(JSON.stringify(buildSampleJsonReport(audit, info)))).toEqual(report);
    }
    for (const [id, summary] of Object.entries(expected.audits)) {
      expect(repository.getAudit(id)).toMatchObject({
        name: summary.name,
        auditor: summary.auditor,
        status: summary.status,
        useAi: summary.useAi,
        plan: summary.plan,
        finishedAt: null,
      });
      expect(repository.getRun(id)).toEqual(expected.runs[id]);
    }
    expect(repository.listDecisions(V2_CLI_ID)).toEqual(expected.decisions);
    expect(repository.listDecisions(V2_APP_ID)).toEqual(expected.appDecisions);
    for (const [key, review] of Object.entries(expected.reviews)) {
      const [pageId = '', criterion = ''] = key.split('/');
      expect(repository.getCriterionReview(V2_APP_ID, pageId, criterion)).toMatchObject(review);
    }
  });

  it('base migrée : fin d’audit refusée tant qu’il reste à décider ; rapport lisible', async () => {
    const repository = open(await v4Copy());
    // Audit de la CLI : deux décisions seulement, il reste des critères à décider.
    expect(() => repository.finishAudit(V2_CLI_ID)).toThrow(AuditIncompleteError);
    expect(repository.getAuditReport(V2_APP_ID)?.pages.map((page) => page.id)).toEqual([
      'page-1',
      'page-2',
      'page-3',
    ]);
  });

  it('échec au milieu de la migration : base intacte, toujours en version 4', async () => {
    const file = await v4Copy();
    // Objet qui gêne la migration : la colonne existe déjà.
    const blocker = new DatabaseSync(file);
    blocker.exec('ALTER TABLE audit ADD COLUMN finished_at TEXT');
    blocker.close();
    expect(() => openSqliteAuditRepository(file)).toThrow(StoreOpenError);
    const db = raw(file);
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 4 });
    expect(db.prepare('SELECT count(*) AS n FROM attachment').get()).toEqual({ n: 1 });
  });
});

/**
 * Base enregistrée en version 5 (étape 5.5) : celle de la version 4, dont l'audit de la CLI est
 * entièrement décidé et terminé le 14 décembre 2026.
 */
const V5_DB = fileURLToPath(new URL('./__fixtures__/audits-v5.db', import.meta.url));
const V5_EXPECTED = fileURLToPath(
  new URL('./__fixtures__/audits-v5.expected.json', import.meta.url),
);

interface ExpectedV5 extends Omit<ExpectedV4, 'summaries' | 'audits'> {
  summaries: StoredAuditSummary[];
  audits: Record<string, ExpectedV4['audits'][string] & { finishedAt: string | null }>;
}

async function v5Copy(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'a11y-migration-v5-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'audits.db');
  await copyFile(V5_DB, file);
  return file;
}

describe('migration de la base : version 5 → 6 (spec 5.6, §6)', () => {
  it('la fixture est bien une base version 5', async () => {
    const db = raw(await v5Copy());
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 5 });
  });

  it('ouverture : version 6, table statement vide, clés étrangères cohérentes', async () => {
    const file = await v5Copy();
    openSqliteAuditRepository(file).close();
    const db = raw(file);
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 6 });
    expect(db.prepare('SELECT count(*) AS n FROM statement').get()).toEqual({ n: 0 });
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(db.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
  });

  it('données identiques : résumés, rapports JSON, audits et dates de fin, lancements, journaux, saisies', async () => {
    const expected = JSON.parse(await readFile(V5_EXPECTED, 'utf8')) as ExpectedV5;
    const repository = open(await v5Copy());
    expect(repository.listAudits()).toEqual(expected.summaries);
    for (const [id, report] of Object.entries(expected.reports)) {
      const audit = repository.getAudit(id);
      if (audit === null) throw new Error(`audit ${id} absent`);
      expect(JSON.parse(JSON.stringify(buildSampleJsonReport(audit, info)))).toEqual(report);
    }
    for (const [id, audit] of Object.entries(expected.audits)) {
      expect(repository.getAudit(id)).toMatchObject(audit);
      expect(repository.getRun(id)).toEqual(expected.runs[id]);
    }
    expect(repository.listDecisions(V2_CLI_ID)).toEqual(expected.decisions);
    expect(repository.listDecisions(V2_APP_ID)).toEqual(expected.appDecisions);
    for (const [key, review] of Object.entries(expected.reviews)) {
      const [pageId = '', criterion = ''] = key.split('/');
      expect(repository.getCriterionReview(V2_APP_ID, pageId, criterion)).toMatchObject(review);
    }
  });

  it('base migrée : déclaration de l’audit terminé enregistrable', async () => {
    const repository = open(await v5Copy());
    expect(repository.getStatement(V2_CLI_ID)).toBeNull();
    const fields = { ...EMPTY_STATEMENT_FIELDS, organisation: 'Ville des Tilleuls' };
    repository.saveStatement({ auditId: V2_CLI_ID, revision: 0, fields });
    expect(repository.getStatement(V2_CLI_ID)).toMatchObject({ revision: 1, fields });
  });

  it('échec au milieu de la migration : base intacte, toujours en version 5', async () => {
    const file = await v5Copy();
    // Objet qui gêne la migration : la table existe déjà.
    const blocker = new DatabaseSync(file);
    blocker.exec('CREATE TABLE statement (x TEXT)');
    blocker.close();
    expect(() => openSqliteAuditRepository(file)).toThrow(StoreOpenError);
    const db = raw(file);
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 5 });
    expect(db.prepare('SELECT count(*) AS n FROM audit').get()).toEqual({ n: 4 });
  });
});
