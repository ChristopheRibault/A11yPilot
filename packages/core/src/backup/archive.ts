import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  chmod,
  link,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { basename, join } from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';
import { promisify } from 'node:util';
import { ATTACHMENTS_DIRECTORY } from '../store/attachment-files.ts';
import { STORE_SCHEMA_VERSION } from '../store/schema.ts';
import { AUDIT_DATABASE_FILE } from '../store/types.ts';

// Archives de la base et des fichiers qu'elle cite (spec 6.1, §16.1 et §16.3).

/** Nombre d'archives gardées. */
export const BACKUPS_KEPT = 14;

/** Archive d'un dossier de sauvegardes. */
export interface BackupFile {
  name: string;
  date: Date;
  size: number;
}

export interface BackupResult {
  name: string;
  /** Fichiers joints à la base. */
  files: number;
  /** Fichiers cités par la base, absents du disque. */
  missing: string[];
  /** Anciennes archives supprimées. */
  removed: string[];
}

/** Sauvegarde ou restauration impossible ; message destiné à l'utilisateur. */
export class BackupError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'BackupError';
  }
}

/** Aucune base dans le dossier de données : rien à sauvegarder. */
export class NoDatabaseError extends BackupError {
  constructor(dataDir: string) {
    super(`Aucune base d’audits dans ${dataDir} : rien à sauvegarder.`);
    this.name = 'NoDatabaseError';
  }
}

const ARTIFACTS_DIRECTORY = 'artifacts';
const DAY_MS = 24 * 3_600_000;
/** Dossiers de travail ; le point initial les distingue des archives. */
const BACKUP_WORK_PREFIX = '.en-cours-';
const RESTORE_WORK_PREFIX = '.restauration-';
const BACKUP_NAME = /^allytandem-(\d{4}-\d{2}-\d{2}T)(\d{2})(\d{2})(\d{2})Z\.tar\.gz$/;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Erreur à montrer : la nôtre telle quelle, une autre précédée de ce qui a échoué. */
const asBackupError = (prefix: string, error: unknown) =>
  error instanceof BackupError
    ? error
    : new BackupError(`${prefix} : ${messageOf(error)}`, { cause: error });

/** Commande du système ; `COPYFILE_DISABLE` : pas de fichiers `._…` ajoutés par `tar` sur macOS. */
async function run(command: 'tar' | 'gzip', ...args: string[]): Promise<string> {
  const { stdout } = await promisify(execFile)(command, args, {
    env: { ...process.env, COPYFILE_DISABLE: '1' },
    maxBuffer: 256 * 1024 * 1024,
  });
  return stdout;
}

/** Noms des fichiers d'une archive, lue jusqu'au bout : une archive tronquée est une erreur. */
const archiveEntries = async (archive: string) =>
  (await run('tar', '-tzf', archive)).split('\n').filter((name) => name !== '');

/** Nom de l'archive d'une date, à la seconde, en temps universel. */
export function backupFileName(date: Date): string {
  return `allytandem-${date.toISOString().slice(0, 19).replaceAll(':', '')}Z.tar.gz`;
}

/** Date donnée par un nom d'archive ; `null` pour un autre fichier. */
export function backupDateOf(name: string): Date | null {
  const match = BACKUP_NAME.exec(name);
  if (match === null) return null;
  const date = new Date(`${match[1]}${match[2]}:${match[3]}:${match[4]}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Archives du dossier, la plus récente d'abord ; les autres fichiers sont ignorés. */
export async function listBackups(backupDir: string): Promise<BackupFile[]> {
  const files: BackupFile[] = [];
  for (const name of await readdir(backupDir)) {
    const date = backupDateOf(name);
    if (date !== null) files.push({ name, date, size: (await stat(join(backupDir, name))).size });
  }
  return files.sort((a, b) => b.date.getTime() - a.date.getTime());
}

/** Base saine et lisible par cette version de l'outil ; erreur sinon. */
function checkDatabase(file: string): void {
  const db = new DatabaseSync(file);
  try {
    const result = db.prepare('PRAGMA quick_check(1)').get()?.['quick_check'];
    if (result !== 'ok') throw new BackupError(`base abîmée (${String(result)})`);
    const version = Number(db.prepare('PRAGMA user_version').get()?.['user_version']);
    if (version > STORE_SCHEMA_VERSION)
      throw new BackupError(
        `base de version ${version}, plus récente que celle de l’outil (${STORE_SCHEMA_VERSION})`,
      );
  } finally {
    db.close();
  }
}

/** Fichiers cités par la base, relatifs au dossier de données. */
function citedFiles(file: string): string[] {
  const db = new DatabaseSync(file);
  try {
    // Une base d'avant la version 4 n'a pas encore d'images de l'auditeur.
    const hasAttachments =
      db
        .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'attachment'")
        .get() !== undefined;
    const rows = db
      .prepare(
        `SELECT '${ARTIFACTS_DIRECTORY}/' || audit_id || '/' || dom_ref AS path
           FROM page WHERE dom_ref IS NOT NULL
         UNION SELECT '${ARTIFACTS_DIRECTORY}/' || audit_id || '/' || screenshot_ref
           FROM page WHERE screenshot_ref IS NOT NULL
         UNION SELECT '${ARTIFACTS_DIRECTORY}/' || p.audit_id || '/' || (e.data ->> '$.ref')
           FROM evidence e
           JOIN finding f ON e.finding_rowid = f.id
           JOIN detector_run r ON f.run_rowid = r.id
           JOIN page p ON r.page_rowid = p.id
           WHERE e.kind = 'screenshot'
         ${
           hasAttachments
             ? `UNION SELECT '${ATTACHMENTS_DIRECTORY}/' || p.audit_id || '/' || a.file
                  FROM attachment a
                  JOIN criterion_verdict v ON a.verdict_rowid = v.id
                  JOIN page p ON v.page_rowid = p.id`
             : ''
         }
         ORDER BY 1`,
      )
      .all();
    return rows.map((row) => String(row['path']));
  } finally {
    db.close();
  }
}

const isFile = (path: string) =>
  lstat(path).then(
    (stats) => stats.isFile(),
    () => false,
  );

/** Écrit et relit l'archive dans `work` ; rend les fichiers joints et ceux qui manquent. */
async function writeArchive(dataDir: string, work: string, archive: string) {
  const copy = join(work, AUDIT_DATABASE_FILE);
  const source = new DatabaseSync(join(dataDir, AUDIT_DATABASE_FILE), {
    readOnly: true,
    timeout: 5000,
  });
  try {
    // Copie en une seule étape : une écriture de l'application ne la fait pas recommencer.
    await backup(source, copy, { rate: 2 ** 30 });
  } finally {
    source.close();
  }
  checkDatabase(copy);

  const present: string[] = [];
  const missing: string[] = [];
  for (const path of citedFiles(copy))
    ((await isFile(join(dataDir, path))) ? present : missing).push(path);

  const list = join(work, 'liste');
  await writeFile(list, present.map((path) => `${path}\n`).join(''));
  // En trois étapes : les `tar` de Linux et de macOS ne lisent pas une liste après un fichier.
  const plain = archive.replace(/\.gz$/, '');
  await run('tar', '-cf', plain, '-C', work, AUDIT_DATABASE_FILE);
  await rm(copy);
  if (present.length > 0) await run('tar', '-rf', plain, '-C', dataDir, '-T', list);
  await run('gzip', plain);

  const entries = new Set(await archiveEntries(archive));
  const lost = [AUDIT_DATABASE_FILE, ...present].filter((path) => !entries.has(path));
  if (lost.length > 0) throw new BackupError(`archive incomplète (${lost[0]} absent)`);
  return { files: present.length, missing };
}

/** Restes d'une sauvegarde interrompue (processus tué) ; une sauvegarde en cours n'est pas touchée. */
async function removeStaleWork(backupDir: string): Promise<void> {
  for (const name of await readdir(backupDir)) {
    if (!name.startsWith(BACKUP_WORK_PREFIX)) continue;
    const path = join(backupDir, name);
    if (Date.now() - (await stat(path)).mtimeMs > DAY_MS) await rm(path, { recursive: true });
  }
}

/** Écrit une archive contrôlée, puis supprime les plus anciennes. */
export async function createBackup(options: {
  dataDir: string;
  backupDir: string;
  now?: Date;
  keep?: number;
}): Promise<BackupResult> {
  const { dataDir, backupDir, now = new Date(), keep = BACKUPS_KEPT } = options;
  if (!existsSync(join(dataDir, AUDIT_DATABASE_FILE))) throw new NoDatabaseError(dataDir);
  const name = backupFileName(now);
  let work: string | undefined;
  try {
    await removeStaleWork(backupDir);
    work = await mkdtemp(join(backupDir, BACKUP_WORK_PREFIX));
    const archive = join(work, name);
    const content = await writeArchive(dataDir, work, archive);
    await chmod(archive, 0o600);
    const handle = await open(archive, 'r');
    await handle.sync().finally(() => handle.close());
    // `link` refuse un nom déjà pris, contrairement à `rename`.
    await link(archive, join(backupDir, name));

    const removed = (await listBackups(backupDir)).slice(keep).map((file) => file.name);
    for (const old of removed) await rm(join(backupDir, old));
    return { name, ...content, removed };
  } catch (error) {
    throw asBackupError('Sauvegarde impossible', error);
  } finally {
    if (work !== undefined) await rm(work, { recursive: true, force: true });
  }
}

/** Contenu permis : la base, les preuves, les images ; ni chemin qui sort, ni lien. */
function checkEntries(entries: readonly string[]): void {
  const allowed = new RegExp(
    `^(${AUDIT_DATABASE_FILE}|(${ARTIFACTS_DIRECTORY}|${ATTACHMENTS_DIRECTORY})(/.*)?)$`,
  );
  const unexpected = entries.find((name) => !allowed.test(name) || name.split('/').includes('..'));
  if (unexpected !== undefined) throw new BackupError(`contenu inattendu (${unexpected})`);
  if (!entries.includes(AUDIT_DATABASE_FILE))
    throw new BackupError(`${AUDIT_DATABASE_FILE} absent de l’archive`);
}

async function checkFileTypes(dir: string): Promise<void> {
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true }))
    if (!entry.isFile() && !entry.isDirectory())
      throw new BackupError(`contenu inattendu (${entry.name})`);
}

/** Remet une archive en place dans un dossier de données vide. */
export async function restoreBackup(options: { archive: string; dataDir: string }): Promise<void> {
  const { archive, dataDir } = options;
  const refuse = (reason: string) => new BackupError(`Restauration refusée : ${reason}.`);
  await mkdir(dataDir, { recursive: true });
  if ((await readdir(dataDir)).length > 0) throw refuse(`le dossier ${dataDir} n’est pas vide`);
  if (!(await isFile(archive))) throw refuse(`archive ${basename(archive)} introuvable`);

  const work = await mkdtemp(join(dataDir, RESTORE_WORK_PREFIX));
  try {
    const entries = await archiveEntries(archive).catch((error: unknown) => {
      throw new BackupError('archive illisible ou incomplète', { cause: error });
    });
    checkEntries(entries);
    await run('tar', '-xzf', archive, '-C', work);
    await checkFileTypes(work);
    try {
      checkDatabase(join(work, AUDIT_DATABASE_FILE));
    } catch (error) {
      throw asBackupError('base illisible', error);
    }
    // La base en dernier : sa présence dit que la restauration est complète.
    for (const name of [ARTIFACTS_DIRECTORY, ATTACHMENTS_DIRECTORY, AUDIT_DATABASE_FILE])
      if (existsSync(join(work, name))) await rename(join(work, name), join(dataDir, name));
  } catch (error) {
    throw refuse(messageOf(error));
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
