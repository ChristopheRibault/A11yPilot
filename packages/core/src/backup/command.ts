import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import {
  BackupError,
  NoDatabaseError,
  backupDateOf,
  createBackup,
  listBackups,
  restoreBackup,
} from './archive.ts';
import { runSchedule } from './schedule.ts';

// Commandes du service `backup` (spec 6.1, §16.2).

export interface BackupCommandDeps {
  env: Readonly<Record<string, string | undefined>>;
  out: (line: string) => void;
  err: (line: string) => void;
  now: () => Date;
  signal: AbortSignal;
}

const USAGE = `Usage : sauvegarder | lister | restaurer <archive> | planifier
  sauvegarder          écrit une archive de la base, des preuves et des images
  lister               archives présentes, la plus récente d’abord
  restaurer <archive>  remet une archive en place, dans un dossier de données vide
  planifier            sauvegarde chaque nuit (commande par défaut du service)`;

const sizeLabel = (bytes: number) =>
  `${(bytes / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mio`;

const missingLabel = (missing: readonly string[]) =>
  missing.length === 1
    ? `Attention : 1 fichier cité par la base est introuvable (${missing[0]}).`
    : `Attention : ${missing.length} fichiers cités par la base sont introuvables (${missing[0]}…).`;

const interruptibleSleep = (ms: number, signal: AbortSignal) =>
  delay(ms, undefined, { signal }).catch(() => undefined);

/** Commande reconnue, avec le bon nombre d'arguments. */
function isValid([command, archive, ...rest]: readonly string[]): boolean {
  if (rest.length > 0) return false;
  if (command === 'restaurer') return archive !== undefined && backupDateOf(archive) !== null;
  return (
    archive === undefined &&
    command !== undefined &&
    /^(sauvegarder|lister|planifier)$/.test(command)
  );
}

/** Exécute une commande ; rend le code de sortie : 0 réussite, 1 échec, 2 mauvais usage. */
export async function runBackupCommand(
  argv: readonly string[],
  deps: BackupCommandDeps,
): Promise<number> {
  const { env, out, err, now, signal } = deps;
  if (!isValid(argv)) {
    err(USAGE);
    return 2;
  }
  const dataDir = env['A11Y_DATA_DIR']?.trim() ?? '';
  const backupDir = env['A11Y_BACKUP_DIR']?.trim() ?? '';
  if (dataDir === '' || backupDir === '') {
    err(`Variable ${dataDir === '' ? 'A11Y_DATA_DIR' : 'A11Y_BACKUP_DIR'} absente.`);
    return 2;
  }

  const save = async () => {
    const { name, files, missing, removed } = await createBackup({
      dataDir,
      backupDir,
      now: now(),
    });
    out(`Sauvegarde faite : ${name} (base et ${files} fichiers).`);
    if (missing.length > 0) err(missingLabel(missing));
    if (removed.length > 0) out(`Anciennes sauvegardes supprimées : ${removed.join(', ')}.`);
  };

  const [command, archive = ''] = argv;
  try {
    switch (command ?? '') {
      case 'sauvegarder':
        await save();
        break;
      case 'lister': {
        const backups = await listBackups(backupDir);
        for (const { name, size } of backups) out(`${name}  ${sizeLabel(size)}`);
        if (backups.length === 0) out('Aucune sauvegarde.');
        break;
      }
      case 'restaurer':
        await restoreBackup({ archive: join(backupDir, archive), dataDir });
        out(`Sauvegarde restaurée : ${archive}.`);
        break;
      default:
        await runSchedule({
          backup: async () => {
            try {
              await save();
            } catch (error) {
              // Installation neuve : ce n'est pas un échec, la nuit suivante suffit.
              if (!(error instanceof NoDatabaseError)) throw error;
              out(error.message);
            }
          },
          latest: async () => (await listBackups(backupDir))[0]?.date ?? null,
          now,
          sleep: interruptibleSleep,
          log: out,
          signal,
        });
    }
    return 0;
  } catch (error) {
    if (!(error instanceof BackupError)) throw error;
    err(error.message);
    return 1;
  }
}
