import { execFile } from 'node:child_process';
import { readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { filledDataDir, temporaryDir } from './backup.fixture.ts';
import { runBackupCommand } from './command.ts';

// Commandes du service `backup` (spec 6.1, §16.2).

const NAME = 'allytandem-2026-12-16T020000Z.tar.gz';

async function run(argv: string[], env: Record<string, string>) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runBackupCommand(argv, {
    env,
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    now: () => new Date('2026-12-16T02:00:00.000Z'),
    signal: new AbortController().signal,
  });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

async function setup() {
  const { dataDir } = await filledDataDir();
  const backupDir = await temporaryDir();
  return { dataDir, backupDir, env: { A11Y_DATA_DIR: dataDir, A11Y_BACKUP_DIR: backupDir } };
}

describe('sauvegarder, lister, restaurer', () => {
  it('sauvegarde, la liste, puis la restaure', async () => {
    const { env } = await setup();
    const saved = await run(['sauvegarder'], env);
    expect(saved).toMatchObject({ code: 0, err: '' });
    expect(saved.out).toContain(NAME);

    const listed = await run(['lister'], env);
    expect(listed.code).toBe(0);
    expect(listed.out).toContain(NAME);

    const target = await temporaryDir();
    const restored = await run(['restaurer', NAME], { ...env, A11Y_DATA_DIR: target });
    expect(restored).toMatchObject({ code: 0, err: '' });
    expect(await readdir(target)).toContain('audits.db');
  });

  it('fichiers cités absents : réussite, mais signalés', async () => {
    const { env, dataDir } = await setup();
    await rm(join(dataDir, 'attachments'), { recursive: true });
    const { code, err } = await run(['sauvegarder'], env);
    expect(code).toBe(0);
    expect(err).toMatch(/1 fichier cité par la base est introuvable/);
  });

  it('aucune sauvegarde : le dit', async () => {
    const { env } = await setup();
    expect(await run(['lister'], env)).toMatchObject({ code: 0, out: 'Aucune sauvegarde.' });
  });

  it('échec : code 1, message seul, sans trace technique', async () => {
    const { env } = await setup();
    const { code, err } = await run(['restaurer', NAME], env);
    expect(code).toBe(1);
    expect(err).toMatch(/Restauration refusée/);
    expect(err).not.toMatch(/\n\s+at /);
  });

  it('planifier : aucune base encore, ce n’est pas un échec à réessayer toutes les heures', async () => {
    const controller = new AbortController();
    const out: string[] = [];
    const err: string[] = [];
    const running = runBackupCommand(['planifier'], {
      env: { A11Y_DATA_DIR: await temporaryDir(), A11Y_BACKUP_DIR: await temporaryDir() },
      out: (line) => out.push(line),
      err: (line) => err.push(line),
      now: () => new Date('2026-12-16T10:00:00.000Z'),
      signal: controller.signal,
    });
    await expect.poll(() => out.join('\n')).toContain('rien à sauvegarder');
    await expect.poll(() => out.join('\n')).toContain('2026-12-17 02:00');
    controller.abort();
    expect(await running).toBe(0);
    expect(err).toEqual([]);
  });
});

describe('mauvais usage : code 2, rien n’est fait', () => {
  it.each([
    ['sans commande', []],
    ['commande inconnue', ['effacer']],
    ['argument en trop', ['sauvegarder', 'x']],
    ['restaurer sans archive', ['restaurer']],
    ['chemin au lieu d’un nom', ['restaurer', `../${NAME}`]],
    ['nom qui n’est pas celui d’une archive', ['restaurer', 'audits.db']],
  ])('%s', async (_case, argv) => {
    const { env, backupDir } = await setup();
    const { code, err } = await run(argv, env);
    expect(code).toBe(2);
    expect(err).toContain('Usage');
    expect(await readdir(backupDir)).toEqual([]);
  });

  it.each(['A11Y_DATA_DIR', 'A11Y_BACKUP_DIR'])('%s absent', async (name) => {
    const { env } = await setup();
    const { code, err } = await run(['sauvegarder'], { ...env, [name]: '' });
    expect(code).toBe(2);
    expect(err).toContain(name);
  });
});

describe('processus réel', () => {
  const MAIN = fileURLToPath(new URL('./main.ts', import.meta.url));

  it('code de sortie et message transmis', async () => {
    const { env } = await setup();
    const start = (dataDir: string, ...argv: string[]) =>
      new Promise<{ code: number; text: string }>((resolve) => {
        const options = { env: { PATH: process.env['PATH'], ...env, A11Y_DATA_DIR: dataDir } };
        execFile(process.execPath, [MAIN, ...argv], options, (error, stdout, stderr) =>
          resolve({ code: error === null ? 0 : Number(error.code), text: stdout + stderr }),
        );
      });
    expect(await start(env.A11Y_DATA_DIR, 'sauvegarder')).toMatchObject({
      code: 0,
      text: expect.stringMatching(/allytandem-.*\.tar\.gz/) as string,
    });
    // Base à part : à côté de celle de l'application, son journal d'écriture suffirait à la relire.
    const damaged = await temporaryDir();
    await writeFile(join(damaged, 'audits.db'), 'ceci n’est pas une base');
    const failed = await start(damaged, 'sauvegarder');
    expect(failed.code).toBe(1);
    expect(failed.text).toContain('Sauvegarde impossible');
    expect(failed.text).not.toContain('EEXIST');
  });
});
