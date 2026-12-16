// Sauvegarde de chaque nuit (spec 6.1, §16.2).

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Heure de la sauvegarde, en temps universel. */
const BACKUP_HOUR = 2;

export interface ScheduleOptions {
  /** Fait une sauvegarde ; une promesse rejetée est un échec. */
  backup: () => Promise<void>;
  /** Date de la dernière archive ; `null` s'il n'y en a pas. */
  latest: () => Promise<Date | null>;
  now: () => Date;
  /** Attente, interrompue par le signal sans erreur. */
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  log: (line: string) => void;
  signal: AbortSignal;
}

/** Prochaine échéance : 2 h en temps universel, strictement après `now`. */
export function nextBackupAt(now: Date): Date {
  const next = new Date(now);
  next.setUTCHours(BACKUP_HOUR, 0, 0, 0);
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next;
}

/** Sauvegarde chaque nuit, jusqu'au signal d'arrêt. */
export async function runSchedule(options: ScheduleOptions): Promise<void> {
  const { backup, latest, now, sleep, log, signal } = options;

  const waitUntil = async (date: Date) => {
    log(
      `Prochaine sauvegarde : ${date.toISOString().slice(0, 16).replace('T', ' ')} (temps universel).`,
    );
    // Une minuterie peut finir un peu trop tôt : sans la boucle, deux sauvegardes la même nuit.
    while (!signal.aborted && now() < date) await sleep(date.getTime() - now().getTime(), signal);
  };

  const last = await latest();
  if (last !== null && now().getTime() - last.getTime() <= DAY_MS)
    await waitUntil(nextBackupAt(now()));
  while (!signal.aborted) {
    let next: Date;
    try {
      await backup();
      next = nextBackupAt(now());
    } catch (error) {
      log(`Échec : ${error instanceof Error ? error.message : String(error)}`);
      next = new Date(now().getTime() + HOUR_MS);
    }
    await waitUntil(next);
  }
}
