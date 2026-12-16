import { describe, expect, it } from 'vitest';
import { nextBackupAt, runSchedule } from './schedule.ts';

// Sauvegarde de chaque nuit (spec 6.1, §16.2) : horloge et attente factices.

const HOUR = 3_600_000;

describe('nextBackupAt', () => {
  it.each([
    ['2026-12-16T01:59:59.000Z', '2026-12-16T02:00:00.000Z'],
    ['2026-12-16T02:00:00.000Z', '2026-12-17T02:00:00.000Z'],
    ['2026-12-31T15:00:00.000Z', '2027-01-01T02:00:00.000Z'],
  ])('%s → %s', (now, next) => {
    expect(nextBackupAt(new Date(now)).toISOString()).toBe(next);
  });
});

/**
 * Déroule `waits` attentes à partir de `start`, puis arrête ; rend les dates des sauvegardes.
 * `failing` : rangs des sauvegardes qui échouent.
 */
async function simulate(options: {
  start: string;
  latest: string | null;
  waits: number;
  failing?: number[];
}) {
  const { start, latest, waits, failing = [] } = options;
  const controller = new AbortController();
  let clock = new Date(start).getTime();
  let waited = 0;
  const backups: string[] = [];
  const lines: string[] = [];
  await runSchedule({
    now: () => new Date(clock),
    latest: () => Promise.resolve(latest === null ? null : new Date(latest)),
    backup: () => {
      backups.push(new Date(clock).toISOString());
      return failing.includes(backups.length)
        ? Promise.reject(new Error('disque plein'))
        : Promise.resolve();
    },
    sleep: (ms) => {
      clock += ms;
      waited += 1;
      if (waited >= waits) controller.abort();
      return Promise.resolve();
    },
    log: (line) => lines.push(line),
    signal: controller.signal,
  });
  return { backups, log: lines.join('\n') };
}

describe('runSchedule', () => {
  it('dernière sauvegarde récente : attend la nuit, puis une par nuit', async () => {
    const { backups } = await simulate({
      start: '2026-12-16T10:00:00.000Z',
      latest: '2026-12-16T02:00:00.000Z',
      waits: 3,
    });
    // La troisième attente est interrompue par l'arrêt : pas de sauvegarde après.
    expect(backups).toEqual(['2026-12-17T02:00:00.000Z', '2026-12-18T02:00:00.000Z']);
  });

  it.each([
    ['aucune sauvegarde', null],
    ['dernière sauvegarde de plus de 24 heures', '2026-12-15T09:59:59.000Z'],
  ])('%s : une tout de suite', async (_case, latest) => {
    const { backups } = await simulate({ start: '2026-12-16T10:00:00.000Z', latest, waits: 1 });
    expect(backups).toEqual(['2026-12-16T10:00:00.000Z']);
  });

  it('échec : écrit dans le journal, nouvel essai une heure plus tard, puis la nuit', async () => {
    const start = '2026-12-16T10:00:00.000Z';
    const { backups, log } = await simulate({ start, latest: null, waits: 3, failing: [1] });
    expect(backups).toEqual([
      start,
      new Date(new Date(start).getTime() + HOUR).toISOString(),
      '2026-12-17T02:00:00.000Z',
    ]);
    expect(log).toContain('disque plein');
  });

  it('arrêt déjà demandé : rien', async () => {
    const controller = new AbortController();
    controller.abort();
    const refuse = () => Promise.reject(new Error('inattendu'));
    await runSchedule({
      now: () => new Date('2026-12-16T10:00:00.000Z'),
      latest: () => Promise.resolve(null),
      backup: refuse,
      sleep: refuse,
      log: () => undefined,
      signal: controller.signal,
    });
  });
});
