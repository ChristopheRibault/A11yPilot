import { execFileSync } from 'node:child_process';
import {
  cp,
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { STORE_SCHEMA_VERSION, openSqliteAuditRepository } from '../store/index.ts';
import {
  BACKUPS_KEPT,
  BackupError,
  NoDatabaseError,
  backupFileName,
  createBackup,
  listBackups,
  restoreBackup,
} from './archive.ts';
import {
  AUDIT_ID,
  DRAFT_ID,
  IMAGE,
  IMAGE_FILE,
  TRAP,
  TRAP_KEY,
  addDraft,
  filledDataDir,
  temporaryDir,
} from './backup.fixture.ts';

// Archives (spec 6.1, §9, §16.1 et §16.3) : sauvegarder, relire, restaurer.

const NOW = new Date('2026-12-16T02:00:00.000Z');
const NAME = 'allytandem-2026-12-16T020000Z.tar.gz';
const tar = (...args: string[]) => execFileSync('tar', args, { encoding: 'utf8' });
/** Contenu d'un fichier, comparable à un `Uint8Array`. */
const bytes = async (...path: string[]) => new Uint8Array(await readFile(join(...path)));

/** Sauvegarde le dossier rempli ; rend aussi les dossiers. */
async function backedUp() {
  const { dataDir, repository } = await filledDataDir();
  const backupDir = await temporaryDir();
  const result = await createBackup({ dataDir, backupDir, now: NOW });
  return { dataDir, repository, backupDir, result, archive: join(backupDir, result.name) };
}

/** Archive faite à la main, à partir d'un dossier. */
async function archiveOf(dir: string): Promise<string> {
  const archive = join(await temporaryDir(), NAME);
  tar('-czf', archive, '-C', dir, ...(await readdir(dir)));
  return archive;
}

describe('noms et liste des archives', () => {
  it('date à la seconde, en temps universel', () => {
    expect(backupFileName(new Date('2026-12-16T23:05:09.123Z'))).toBe(
      'allytandem-2026-12-16T230509Z.tar.gz',
    );
  });

  it('la plus récente d’abord, autres fichiers ignorés', async () => {
    const dir = await temporaryDir();
    const old = 'allytandem-2026-12-14T020000Z.tar.gz';
    for (const name of [old, NAME, 'notes.txt', '.en-cours', `${NAME}.partiel`])
      await writeFile(join(dir, name), 'abc');
    expect(await listBackups(dir)).toEqual([
      { name: NAME, date: NOW, size: 3 },
      { name: old, date: new Date('2026-12-14T02:00:00.000Z'), size: 3 },
    ]);
  });
});

describe('sauvegarde (spec 6.1, §16.1)', () => {
  it('archive datée, lisible par son seul propriétaire, sans reste à côté', async () => {
    const { backupDir, result, archive } = await backedUp();
    // Deux pages auditées (DOM et capture), la capture du piège, l'image de l'auditeur.
    expect(result).toEqual({ name: NAME, files: 6, missing: [], removed: [] });
    expect(await readdir(backupDir)).toEqual([NAME]);
    expect((await stat(archive)).mode & 0o777).toBe(0o600);
  });

  it('contient la base et les fichiers qu’elle cite, rien d’autre', async () => {
    const { archive } = await backedUp();
    const names = tar('-tzf', archive).trim().split('\n').sort();
    expect(names).toHaveLength(7);
    expect(names).toContain('audits.db');
    expect(names).toContain(`artifacts/${AUDIT_ID}/${TRAP_KEY}`);
    expect(names).toContain(`attachments/${AUDIT_ID}/${IMAGE_FILE}`);
    expect(names.filter((name) => /logs|llm-cache|audit-en-cours/.test(name))).toEqual([]);
  });

  it('pendant des écritures : base saine, avec tout ce qui était enregistré avant', async () => {
    const { dataDir, repository } = await filledDataDir();
    const backupDir = await temporaryDir();
    // Encore dans le journal d'écriture de SQLite, pas dans le fichier de la base.
    addDraft(repository, DRAFT_ID, 'Jardin botanique');
    const running = createBackup({ dataDir, backupDir, now: NOW });
    let written = 0;
    const timer = setInterval(() => {
      written += 1;
      const id = `00000000-0000-4000-8000-${String(written).padStart(12, '0')}`;
      addDraft(repository, id, `Brouillon ${written}`);
    }, 1);
    const result = await running.finally(() => clearInterval(timer));
    expect(written).toBeGreaterThan(0);

    const target = await temporaryDir();
    await restoreBackup({ archive: join(backupDir, result.name), dataDir: target });
    const db = new DatabaseSync(join(target, 'audits.db'));
    expect(db.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
    const names = db.prepare('SELECT name FROM audit').all();
    db.close();
    expect(names).toContainEqual({ name: 'Médiathèque des Tilleuls' });
    expect(names).toContainEqual({ name: 'Jardin botanique' });
  });

  it('fichier cité absent du disque : signalé, sauvegarde faite', async () => {
    const { dataDir } = await filledDataDir();
    const lost = `attachments/${AUDIT_ID}/${IMAGE_FILE}`;
    await rm(join(dataDir, lost));
    const backupDir = await temporaryDir();
    const result = await createBackup({ dataDir, backupDir, now: NOW });
    expect(result).toMatchObject({ files: 5, missing: [lost] });
    expect(await listBackups(backupDir)).toHaveLength(1);
  });

  it('aucune base : erreur dédiée, base non créée, aucune archive', async () => {
    const dataDir = await temporaryDir();
    const backupDir = await temporaryDir();
    await expect(createBackup({ dataDir, backupDir, now: NOW })).rejects.toThrow(NoDatabaseError);
    expect(await readdir(dataDir)).toEqual([]);
    expect(await readdir(backupDir)).toEqual([]);
  });

  it('échec : ni archive ni reste, anciennes sauvegardes gardées', async () => {
    const dataDir = await temporaryDir();
    await writeFile(join(dataDir, 'audits.db'), 'ceci n’est pas une base');
    const backupDir = await temporaryDir();
    const old = 'allytandem-2026-12-14T020000Z.tar.gz';
    await writeFile(join(backupDir, old), 'abc');
    await expect(createBackup({ dataDir, backupDir, now: NOW, keep: 1 })).rejects.toThrow(
      BackupError,
    );
    expect(await readdir(backupDir)).toEqual([old]);
  });

  it('même seconde qu’une archive existante : refusé, archive intacte', async () => {
    const { dataDir, backupDir, archive } = await backedUp();
    const before = await bytes(archive);
    await expect(createBackup({ dataDir, backupDir, now: NOW })).rejects.toThrow(BackupError);
    expect(await bytes(archive)).toEqual(before);
    expect(await readdir(backupDir)).toEqual([NAME]);
  });

  it('restes d’une sauvegarde tuée : effacés après 24 heures, pas ceux d’une sauvegarde en cours', async () => {
    const { dataDir } = await filledDataDir();
    const backupDir = await temporaryDir();
    for (const name of ['.en-cours-ancien', '.en-cours-recent']) await mkdir(join(backupDir, name));
    const twoDaysAgo = new Date(Date.now() - 48 * 3_600_000);
    await utimes(join(backupDir, '.en-cours-ancien'), twoDaysAgo, twoDaysAgo);
    await createBackup({ dataDir, backupDir, now: NOW });
    expect((await readdir(backupDir)).sort()).toEqual(['.en-cours-recent', NAME]);
  });

  it('base d’avant les images de l’auditeur (version 3) : sauvegardée', async () => {
    const dataDir = await temporaryDir();
    const old = new URL('../store/__fixtures__/audits-v3.db', import.meta.url);
    await cp(old, join(dataDir, 'audits.db'));
    const backupDir = await temporaryDir();
    await createBackup({ dataDir, backupDir, now: NOW });
    expect(await listBackups(backupDir)).toHaveLength(1);
  });

  it('garde les 14 plus récentes, ne touche pas aux autres fichiers', async () => {
    const { dataDir } = await filledDataDir();
    const backupDir = await temporaryDir();
    const days = Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(2, '0'));
    const nameOf = (day: string) => `allytandem-2026-12-${day}T020000Z.tar.gz`;
    for (const day of days) await writeFile(join(backupDir, nameOf(day)), 'abc');
    await writeFile(join(backupDir, 'a-garder.txt'), 'abc');
    const result = await createBackup({ dataDir, backupDir, now: NOW });
    expect(BACKUPS_KEPT).toBe(14);
    expect([...result.removed].sort()).toEqual([nameOf('01'), nameOf('02')]);
    expect((await listBackups(backupDir)).map(({ name }) => name)).toEqual([
      NAME,
      ...days.slice(2).reverse().map(nameOf),
    ]);
    expect(await readdir(backupDir)).toContain('a-garder.txt');
  });
});

describe('restauration (spec 6.1, §16.3)', () => {
  it('audits, preuves et images identiques', async () => {
    const { archive, repository } = await backedUp();
    const target = await temporaryDir();
    await restoreBackup({ archive, dataDir: target });

    expect((await readdir(target)).sort()).toEqual(['artifacts', 'attachments', 'audits.db']);
    expect(await bytes(target, 'artifacts', AUDIT_ID, TRAP_KEY)).toEqual(TRAP);
    expect(await bytes(target, 'attachments', AUDIT_ID, IMAGE_FILE)).toEqual(IMAGE);
    const restored = openSqliteAuditRepository(join(target, 'audits.db'));
    try {
      expect(restored.getAudit(AUDIT_ID)).toEqual(repository.getAudit(AUDIT_ID));
      expect(restored.listAttachments(AUDIT_ID, 'page-1', '1.1')).toEqual(
        repository.listAttachments(AUDIT_ID, 'page-1', '1.1'),
      );
    } finally {
      restored.close();
    }
  });

  it('dossier de données absent : créé', async () => {
    const { archive } = await backedUp();
    const target = join(await temporaryDir(), 'donnees');
    await restoreBackup({ archive, dataDir: target });
    expect(await readdir(target)).toContain('audits.db');
  });

  it('dossier non vide : refusé, rien ne change', async () => {
    const { archive } = await backedUp();
    const target = await temporaryDir();
    await writeFile(join(target, 'audits.db'), 'en service');
    await expect(restoreBackup({ archive, dataDir: target })).rejects.toThrow(
      /Restauration refusée : .* n’est pas vide/,
    );
    expect(await readdir(target)).toEqual(['audits.db']);
    expect(await readFile(join(target, 'audits.db'), 'utf8')).toBe('en service');
  });

  it('base d’une version antérieure : remise telle quelle, sans migration', async () => {
    const source = await temporaryDir();
    const old = new URL('../store/__fixtures__/audits-v5.db', import.meta.url);
    await cp(old, join(source, 'audits.db'));
    const target = await temporaryDir();
    await restoreBackup({ archive: await archiveOf(source), dataDir: target });
    const db = new DatabaseSync(join(target, 'audits.db'));
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 5 });
    db.close();
  });

  describe('archive refusée : le dossier de données reste vide', () => {
    async function refused(archive: string, message: RegExp) {
      const target = await temporaryDir();
      const restoring = restoreBackup({ archive, dataDir: target });
      await expect(restoring).rejects.toThrow(BackupError);
      await expect(restoring).rejects.toThrow(message);
      expect(await readdir(target)).toEqual([]);
    }

    it('absente', async () => {
      await refused(join(await temporaryDir(), NAME), /introuvable/);
    });

    it('tronquée', async () => {
      const { archive } = await backedUp();
      const whole = await readFile(archive);
      await writeFile(archive, whole.subarray(0, Math.floor(whole.length / 2)));
      await refused(archive, /illisible ou incomplète/);
    });

    it('sans base', async () => {
      const source = await temporaryDir();
      await mkdir(join(source, 'artifacts'));
      await writeFile(join(source, 'artifacts', 'a.png'), 'abc');
      await refused(await archiveOf(source), /audits\.db/);
    });

    it('base abîmée', async () => {
      const source = await temporaryDir();
      await writeFile(join(source, 'audits.db'), 'ceci n’est pas une base');
      await refused(await archiveOf(source), /base/);
    });

    it('base plus récente que l’outil', async () => {
      const source = await temporaryDir();
      const db = new DatabaseSync(join(source, 'audits.db'));
      db.exec(`CREATE TABLE t (a); PRAGMA user_version = ${STORE_SCHEMA_VERSION + 1}`);
      db.close();
      await refused(await archiveOf(source), /plus récente/);
    });

    it.each(['fichier inattendu', 'lien symbolique'])('%s', async (kind) => {
      const { dataDir } = await filledDataDir();
      const source = await temporaryDir();
      await cp(join(dataDir, 'audits.db'), join(source, 'audits.db'));
      if (kind === 'lien symbolique') await symlink('/etc', join(source, 'artifacts'));
      else await writeFile(join(source, 'intrus.sh'), 'abc');
      await refused(await archiveOf(source), /contenu inattendu/);
    });
  });
});
