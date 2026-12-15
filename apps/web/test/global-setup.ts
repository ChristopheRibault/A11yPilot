import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  createDirectoryArtifactStore,
  loadRgaaReferential,
  openSqliteAuditRepository,
} from '@a11y-auditor/core/store';
import coreSetup from '@a11y-auditor/core/testing/global-setup';
import {
  largeSampleAudit,
  rateExampleStatuses,
  recordStatuses,
  reportInfoFixture,
  sampleAuditFixture,
} from '@a11y-auditor/core/testing/unit';
import type { TestProject } from 'vitest/node';
import {
  AUDIT_ID,
  CORRUPT_ID,
  DONE_ID,
  EVIDENCE_ID,
  FINISH_ID,
  LARGE_ID,
  OTHER_ID,
  REPORT_ID,
  REPORT_NON_CONFORMITIES,
  REVIEW_ID,
  SCRIPT_EXCERPT,
  STATEMENT_ID,
  STATEMENT_NEXT_ID,
  TINY_PNG,
  type WebServers,
} from './web-fixtures.ts';

declare module 'vitest' {
  interface ProvidedContext {
    /** Adresses des instances de l'application (une par état des données). */
    web: WebServers;
  }
}

const execFileAsync = promisify(execFile);
const APP_DIR = fileURLToPath(new URL('../', import.meta.url));
const NEXT_BIN = createRequire(import.meta.url).resolve('next/dist/bin/next');

/**
 * Environnement commun : télémétrie coupée, fuseau fixé (dates affichées attendues par les tests), et
 * **aucune configuration d'IA** : le processus de travail lancé par les tests n'appelle jamais un
 * fournisseur, même si le terminal du développeur en configure un.
 */
const BASE_ENV = Object.fromEntries(
  Object.entries({ ...process.env, NEXT_TELEMETRY_DISABLED: '1', TZ: 'Europe/Paris' }).filter(
    ([name]) => !name.startsWith('A11Y_LLM_') && name !== 'ANTHROPIC_API_KEY',
  ),
) as NodeJS.ProcessEnv;

/** Base d'un seul audit, rendu illisible : version du RGAA inconnue (`StoreCorruptError` à la lecture). */
async function prepareCorruptDatabase(dataDir: string): Promise<void> {
  const referential = loadRgaaReferential('4.1.2');
  const repository = openSqliteAuditRepository(join(dataDir, 'audits.db'));
  try {
    await repository.saveAudit({
      id: CORRUPT_ID,
      name: 'Corrompu',
      audit: sampleAuditFixture(referential),
      info: reportInfoFixture(referential),
      artifacts: createDirectoryArtifactStore(join(dataDir, 'artifacts', CORRUPT_ID)),
    });
  } finally {
    repository.close();
  }
  const db = new DatabaseSync(join(dataDir, 'audits.db'));
  db.prepare("UPDATE audit SET rgaa_version = '9.9' WHERE id = ?").run(CORRUPT_ID);
  db.close();
}

/** Base de fixture : audit « Essai » (2 décisions posées), puis un audit sans nom, plus récent. */
async function prepareDatabase(dataDir: string): Promise<void> {
  const referential = loadRgaaReferential('4.1.2');
  let current = new Date('2026-12-10T12:00:00.000Z');
  const repository = openSqliteAuditRepository(join(dataDir, 'audits.db'), { now: () => current });
  try {
    const save = (id: string, name?: string) =>
      repository.saveAudit({
        id,
        ...(name === undefined ? {} : { name }),
        audit: sampleAuditFixture(referential),
        info: reportInfoFixture(referential),
        artifacts: createDirectoryArtifactStore(join(dataDir, 'artifacts', id)),
      });
    await save(AUDIT_ID, 'Essai');
    repository.recordDecision({ auditId: AUDIT_ID, pageId: 'page-1', criterion: '1.1', to: 'C' });
    repository.recordDecision({ auditId: AUDIT_ID, pageId: 'page-3', criterion: '8.1', to: 'NC' });
    current = new Date('2026-12-11T09:30:00.000Z');
    await save(OTHER_ID);
  } finally {
    repository.close();
  }
}

/** Fixture de 4.3 dont l'extrait HTML du premier constat du 1.1 contient un script (spec 5.4, §3). */
function evidenceAudit(referential: ReturnType<typeof loadRgaaReferential>) {
  const audit = sampleAuditFixture(referential);
  const page = audit.pages[0];
  const run = page?.audit.ok === true ? page.audit.runs[0] : undefined;
  const first = run?.outcome === 'succeeded' ? run.result.findings[0] : undefined;
  if (first === undefined) throw new Error('constat 1.1 de la fixture attendu');
  first.evidence = first.evidence.map((evidence) =>
    evidence.kind === 'element' ? { ...evidence, html: SCRIPT_EXCERPT } : evidence,
  );
  return audit;
}

/**
 * Base de la grille de saisie (spec 5.3) : un audit « à relire », auditrice Camille, rien de décidé ;
 * pour les preuves (spec 5.4) : un audit dont la capture du piège clavier existe, et un audit
 * « terminé » ; pour la fin d'audit (spec 5.5) : un audit entièrement décidé, et un audit terminé.
 */
async function prepareReviewDatabase(dataDir: string): Promise<void> {
  const referential = loadRgaaReferential('4.1.2');
  // Horloge fixe : le rapport affiche la date de fin (14 décembre 2026 à 18:00, heure de Paris).
  const repository = openSqliteAuditRepository(join(dataDir, 'audits.db'), {
    now: () => new Date('2026-12-14T17:00:00.000Z'),
  });
  try {
    const save = (id: string, name: string, audit = sampleAuditFixture(referential)) =>
      repository.saveAudit({
        id,
        name,
        auditor: 'Camille',
        audit,
        info: reportInfoFixture(referential),
        artifacts: createDirectoryArtifactStore(join(dataDir, 'artifacts', id)),
      });
    await save(REVIEW_ID, 'Médiathèque des Tilleuls');
    await save(EVIDENCE_ID, 'Jardin botanique', evidenceAudit(referential));
    await createDirectoryArtifactStore(join(dataDir, 'artifacts', EVIDENCE_ID)).put(
      'page-1/keyboard/piege.png',
      new Uint8Array(TINY_PNG),
    );
    await save(DONE_ID, 'Office de tourisme');
    await save(LARGE_ID, 'Réseau des bibliothèques', largeSampleAudit(referential, 21));
    await save(FINISH_ID, 'Piscine municipale');
    recordStatuses(repository, FINISH_ID, rateExampleStatuses(referential));
    await prepareReportAudit(dataDir, repository, () => save(REPORT_ID, 'Maison des associations'));
    // Déclaration d'accessibilité (spec 5.6) : deux audits terminés du même site.
    for (const id of [STATEMENT_ID, STATEMENT_NEXT_ID]) {
      await save(id, id === STATEMENT_ID ? 'Théâtre des Marronniers' : 'Théâtre, nouvel audit');
      recordStatuses(repository, id, rateExampleStatuses(referential));
      repository.finishAudit(id);
    }
  } finally {
    repository.close();
  }
  const db = new DatabaseSync(join(dataDir, 'audits.db'));
  db.prepare("UPDATE audit SET status = 'done' WHERE id = ?").run(DONE_ID);
  db.close();
}

/** Audit `REPORT_ID` : statuts de l'exemple, 1.1 de la page-1 détaillé avec une image, terminé. */
async function prepareReportAudit(
  dataDir: string,
  repository: ReturnType<typeof openSqliteAuditRepository>,
  save: () => Promise<unknown>,
): Promise<void> {
  await save();
  recordStatuses(repository, REPORT_ID, rateExampleStatuses(loadRgaaReferential('4.1.2')));
  const review = repository.getCriterionReview(REPORT_ID, 'page-1', '1.1');
  repository.saveReview({
    auditId: REPORT_ID,
    pageId: 'page-1',
    criterion: '1.1',
    revision: review?.revision ?? 0,
    status: 'NC',
    origin: 'manual',
    comment: 'Logo du bandeau et bandeau décoratif.',
    nonConformities: REPORT_NON_CONFORMITIES.map((nc) => ({ ...nc })),
  });
  const file = '0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d.png';
  await mkdir(join(dataDir, 'attachments', REPORT_ID), { recursive: true });
  await writeFile(join(dataDir, 'attachments', REPORT_ID, file), TINY_PNG);
  repository.addAttachment({
    auditId: REPORT_ID,
    pageId: 'page-1',
    criterion: '1.1',
    file,
    mediaType: 'image/png',
    size: TINY_PNG.length,
    caption: 'Logo du bandeau, sans alternative.',
  });
  repository.finishAudit(REPORT_ID);
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => {
        if (address !== null && typeof address === 'object') resolve(address.port);
        else reject(new Error('Port libre introuvable'));
      });
    });
  });
}

/** Attend que l'application réponde (n'importe quel statut HTTP). */
async function waitUntilUp(url: string, child: ChildProcess, timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`next start arrêté (code ${child.exitCode})`);
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  throw new Error(`Application injoignable : ${url}`);
}

async function startApp(
  dataDir: string | undefined,
): Promise<{ url: string; child: ChildProcess }> {
  const port = await freePort();
  const env: NodeJS.ProcessEnv = { ...BASE_ENV };
  if (dataDir === undefined) delete env['A11Y_DATA_DIR'];
  else env['A11Y_DATA_DIR'] = dataDir;
  const child = spawn(
    process.execPath,
    [NEXT_BIN, 'start', '--hostname', '127.0.0.1', '--port', String(port)],
    { cwd: APP_DIR, env, stdio: ['ignore', 'ignore', 'inherit'] },
  );
  const url = `http://127.0.0.1:${port}`;
  await waitUntilUp(url, child);
  return { url, child };
}

/**
 * Navigateur et serveur de fixtures du cœur, application construite une fois (`next build`), puis
 * trois instances : base remplie, dossier sans base, sans dossier de données.
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const stopCore = await coreSetup(project);
  const root = await mkdtemp(join(tmpdir(), 'a11y-web-int-'));
  const children: ChildProcess[] = [];
  const teardown = async () => {
    for (const child of children) child.kill();
    await rm(root, { recursive: true, force: true });
    await stopCore();
  };
  try {
    await execFileAsync(process.execPath, [NEXT_BIN, 'build'], {
      cwd: APP_DIR,
      env: BASE_ENV,
      maxBuffer: 64 * 1024 * 1024,
    });
    const filled = join(root, 'rempli');
    const empty = join(root, 'vide');
    const creationDir = join(root, 'creation');
    const corruptDir = join(root, 'corrompu');
    const reviewDir = join(root, 'saisie');
    const statesDir = join(root, 'etats');
    await mkdir(filled);
    await mkdir(empty);
    await mkdir(corruptDir);
    await mkdir(reviewDir);
    await mkdir(statesDir);
    await prepareDatabase(filled);
    await prepareCorruptDatabase(corruptDir);
    await prepareReviewDatabase(reviewDir);
    // Le dossier de l'instance « création » n'existe pas : l'application le crée avec la base.
    const apps = await Promise.all([
      startApp(filled),
      startApp(empty),
      startApp(undefined),
      startApp(creationDir),
      startApp(corruptDir),
      startApp(reviewDir),
      startApp(statesDir),
    ]);
    children.push(...apps.map((app) => app.child));
    const [full, noDatabase, notConfigured, creation, corrupt, review, states] = apps.map(
      (app) => app.url,
    ) as [string, string, string, string, string, string, string];
    project.provide('web', {
      full,
      noDatabase,
      notConfigured,
      dataDir: filled,
      creation,
      creationDataDir: creationDir,
      corrupt,
      review,
      reviewDataDir: reviewDir,
      states,
      statesDataDir: statesDir,
    });
  } catch (error) {
    await teardown();
    throw error;
  }
  return teardown;
}
