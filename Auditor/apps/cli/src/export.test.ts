import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  createMemoryArtifactStore,
  loadRgaaReferential,
  openSqliteAuditRepository,
  type SampleAudit,
} from '@a11y-auditor/core';
import {
  largeSampleAudit,
  rateExampleStatuses,
  readOds,
  recordStatuses,
  reportInfoFixture,
  sampleAuditFixture,
  sheetOf,
} from '@a11y-auditor/core/testing/unit';
import { describe, expect, it, onTestFinished } from 'vitest';
import { EXIT_CODE, runCli } from './cli.ts';

// `a11y-audit export` (spec 5.7, §6.2) : jamais de navigateur.

const referential = loadRgaaReferential('4.1.2');
const DONE = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
const LARGE = '0b7e2a4c-8d1f-4e3a-b5c6-7d8e9f0a1b2c';
const DRAFT = '4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d';
const GRID = 'grille-audit-mediatheque-des-tilleuls.ods';
const REPORT = 'rapport-audit-mediatheque-des-tilleuls.html';
const IMAGE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

async function temporaryDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'a11y-export-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

/** Dossier de données : un audit terminé, un de 21 pages à relire sans nom, un brouillon. */
async function dataDir(): Promise<string> {
  const dir = await temporaryDir();
  let now = new Date('2026-12-10T10:00:00.000Z');
  const repository = openSqliteAuditRepository(join(dir, 'audits.db'), { now: () => now });
  const save = (id: string, audit: SampleAudit, name?: string) =>
    repository.saveAudit({
      id,
      ...(name === undefined ? {} : { name }),
      audit,
      info: reportInfoFixture(referential),
      artifacts: createMemoryArtifactStore(),
    });
  await save(DONE, sampleAuditFixture(referential), 'Médiathèque des Tilleuls');
  recordStatuses(repository, DONE, rateExampleStatuses(referential));
  // Image de l'auditeur sur le 1.1 de la page-1, non conforme dans l'exemple.
  const file = '0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d.png';
  await mkdir(join(dir, 'attachments', DONE), { recursive: true });
  await writeFile(join(dir, 'attachments', DONE, file), IMAGE);
  repository.addAttachment({
    auditId: DONE,
    pageId: 'page-1',
    criterion: '1.1',
    file,
    mediaType: 'image/png',
    size: IMAGE.length,
    caption: 'Logo du bandeau.',
  });
  repository.finishAudit(DONE);
  now = new Date('2026-12-11T10:00:00.000Z');
  await save(LARGE, largeSampleAudit(referential, 21));
  now = new Date('2026-12-12T10:00:00.000Z');
  repository.createDraft({
    id: DRAFT,
    name: 'Jardin botanique',
    plan: { pages: [{ url: 'https://exemple.fr/' }] },
    useAi: false,
    info: { engine: { name: '@a11y-auditor/core', version: '0.0.0' }, referential },
  });
  repository.close();
  return dir;
}

function harness(env: Record<string, string> = {}) {
  const out = { stdout: '', stderr: '' };
  const io = {
    stdout: (text: string) => void (out.stdout += text),
    stderr: (text: string) => void (out.stderr += text),
  };
  const run = (...argv: string[]) =>
    runCli(['export', ...argv], io, {
      env,
      homeDir: '/inexistant',
      openContext: () => Promise.reject(new Error('aucun navigateur attendu')),
    });
  return { out, run };
}

describe('export sans identifiant : liste des audits', () => {
  it('du plus récent au plus ancien : identifiant, date, état, nom ; code 0', async () => {
    const { out, run } = harness();
    expect(await run('--data', await dataDir())).toBe(EXIT_CODE.ok);
    expect(out.stdout).toBe(
      [
        `${DRAFT}  12/12/2026  Brouillon   Jardin botanique`,
        `${LARGE}  11/12/2026  À relire    (sans nom)`,
        `${DONE}  10/12/2026  Terminé     Médiathèque des Tilleuls`,
        '',
      ].join('\n'),
    );
    expect(out.stderr).toBe('');
  });

  it('base sans audit : phrase, code 0', async () => {
    const dir = await temporaryDir();
    openSqliteAuditRepository(join(dir, 'audits.db')).close();
    const { out, run } = harness({ A11Y_DATA_DIR: dir });
    expect(await run()).toBe(EXIT_CODE.ok);
    expect(out.stdout).toBe('Aucun audit enregistré.\n');
  });
});

describe('export d’un audit', () => {
  it('grille écrite dans le dossier, créé au besoin ; chemin affiché ; code 0', async () => {
    const data = await dataDir();
    const dir = join(await temporaryDir(), 'a', 'b');
    const { out, run } = harness({ A11Y_DATA_DIR: data });
    expect(await run(DONE, '--grille', '--out', dir)).toBe(EXIT_CODE.ok);
    expect(await readdir(dir)).toEqual([GRID]);
    expect(out.stdout).toBe(`Grille d’audit écrite : ${join(dir, GRID)}\n`);
    const sheets = readOds(new Uint8Array(await readFile(join(dir, GRID))));
    expect(sheetOf(sheets, 'P01').cell('D4').text).toBe('NC');
    expect(sheetOf(sheets, 'Synthèse').name).toBe('Synthèse');
  });

  it('sans --grille ni --rapport : les deux fichiers, images de l’auditeur incluses ; code 0', async () => {
    const data = await dataDir();
    const dir = await temporaryDir();
    const { out, run } = harness();
    expect(await run(DONE, '--data', data, '--out', dir)).toBe(EXIT_CODE.ok);
    expect((await readdir(dir)).sort()).toEqual([GRID, REPORT]);
    expect(out.stdout).toBe(
      `Grille d’audit écrite : ${join(dir, GRID)}\nRapport d’audit écrit : ${join(dir, REPORT)}\n`,
    );
    const html = await readFile(join(dir, REPORT), 'utf8');
    expect(html).toContain('<title>Rapport d’audit : Médiathèque des Tilleuls</title>');
    expect(html).toContain(
      `src="data:image/png;base64,${Buffer.from(IMAGE).toString('base64')}" alt="Logo du bandeau."`,
    );
  });

  it('--rapport : le rapport seul', async () => {
    const data = await dataDir();
    const dir = await temporaryDir();
    const { run } = harness();
    expect(await run(DONE, '--rapport', '--data', data, '--out', dir)).toBe(EXIT_CODE.ok);
    expect(await readdir(dir)).toEqual([REPORT]);
  });

  it('21 pages : rapport écrit, grille impossible expliquée, code 1', async () => {
    const data = await dataDir();
    const dir = await temporaryDir();
    const { out, run } = harness();
    expect(await run(LARGE, '--data', data, '--out', dir)).toBe(EXIT_CODE.notAuditable);
    expect(await readdir(dir)).toEqual(['rapport-audit-2026-12-11.html']);
    expect(out.stderr).toContain('prévue pour 20 pages au plus ; cet audit en compte 21.');
    expect(out.stdout).toContain('Rapport d’audit écrit : ');
  });

  it('un seul des deux fichiers déjà présent : rien n’est écrit, code 2', async () => {
    const data = await dataDir();
    const dir = await temporaryDir();
    await writeFile(join(dir, REPORT), 'mon rapport');
    const { out, run } = harness();
    expect(await run(DONE, '--data', data, '--out', dir)).toBe(EXIT_CODE.usage);
    expect(out.stderr).toContain(`Fichier déjà présent, non remplacé : ${join(dir, REPORT)}`);
    expect(await readdir(dir)).toEqual([REPORT]);
    expect(await readFile(join(dir, REPORT), 'utf8')).toBe('mon rapport');
  });

  it('fichier déjà présent : jamais écrasé, code 2', async () => {
    const data = await dataDir();
    const dir = await temporaryDir();
    await writeFile(join(dir, GRID), 'ma grille complétée à la main');
    const { out, run } = harness();
    expect(await run(DONE, '--data', data, '--out', dir)).toBe(EXIT_CODE.usage);
    expect(out.stderr).toContain(`Fichier déjà présent, non remplacé : ${join(dir, GRID)}`);
    expect(await readFile(join(dir, GRID), 'utf8')).toBe('ma grille complétée à la main');
  });

  it('21 pages, --grille : raison, rien d’écrit, code 1', async () => {
    const data = await dataDir();
    const dir = await temporaryDir();
    const { out, run } = harness();
    expect(await run(LARGE, '--grille', '--data', data, '--out', dir)).toBe(EXIT_CODE.notAuditable);
    expect(out.stderr).toContain('prévue pour 20 pages au plus ; cet audit en compte 21.');
    expect(await readdir(dir)).toEqual([]);
  });

  it.each([
    ['inconnu', '00000000-0000-4000-8000-00000000ffff', 'Audit introuvable'],
    ['brouillon', DRAFT, 'Cet audit n’a pas encore de résultats'],
  ])('audit %s : code 2, rien d’écrit', async (_, id, message) => {
    const data = await dataDir();
    const dir = await temporaryDir();
    const { out, run } = harness();
    expect(await run(id, '--data', data, '--out', dir)).toBe(EXIT_CODE.usage);
    expect(out.stderr).toContain(message);
    expect(await readdir(dir)).toEqual([]);
  });

  it('--out désigne un fichier : code 2', async () => {
    const file = join(await temporaryDir(), 'fichier');
    await writeFile(file, '');
    const { out, run } = harness();
    expect(await run(DONE, '--data', await dataDir(), '--out', file)).toBe(EXIT_CODE.usage);
    expect(out.stderr).toContain(`Le chemin de sortie n'est pas un dossier : ${file}`);
  });
});

describe('export : base', () => {
  it('ni --data ni A11Y_DATA_DIR : code 2', async () => {
    const { out, run } = harness();
    expect(await run()).toBe(EXIT_CODE.usage);
    expect(out.stderr).toContain(
      'Dossier de données manquant : --data <dossier> ou A11Y_DATA_DIR.',
    );
  });

  it('dossier sans base : code 2, base non créée', async () => {
    const dir = await temporaryDir();
    const { out, run } = harness();
    expect(await run('--data', dir)).toBe(EXIT_CODE.usage);
    expect(out.stderr).toContain(`Aucune base d’audits dans ${dir}`);
    expect(existsSync(join(dir, 'audits.db'))).toBe(false);
  });

  it('base plus récente que l’outil : code 2', async () => {
    const dir = await temporaryDir();
    const db = new DatabaseSync(join(dir, 'audits.db'));
    db.exec('PRAGMA user_version = 99');
    db.close();
    const { out, run } = harness();
    expect(await run('--data', dir)).toBe(EXIT_CODE.usage);
    expect(out.stderr).toContain('version 99');
  });

  it('erreur imprévue : code 3, base fermée', async () => {
    const dir = await dataDir();
    let closed = 0;
    const out = { stderr: '' };
    const code = await runCli(
      ['export', DONE, '--data', dir],
      { stdout: () => undefined, stderr: (text) => void (out.stderr += text) },
      {
        env: {},
        openContext: () => Promise.reject(new Error('aucun navigateur attendu')),
        openRepository: (file) => {
          const repository = openSqliteAuditRepository(file);
          return {
            ...repository,
            getAuditReport: () => {
              throw new Error('lecture impossible');
            },
            close: () => {
              closed++;
              repository.close();
            },
          };
        },
      },
    );
    expect(code).toBe(EXIT_CODE.unexpected);
    expect(out.stderr).toContain('lecture impossible');
    expect(closed).toBe(1);
  });
});
