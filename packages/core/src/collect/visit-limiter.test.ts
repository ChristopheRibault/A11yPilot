import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { createVisitLimiter, temporaryRefusal, type Visit } from './index.ts';

// Rythme des visites (spec 2.10, §3) : horloge et attente factices.

const NOW = Date.parse('2026-12-16T12:00:00Z');
const MINUTE = 60_000;

describe('temporaryRefusal', () => {
  it.each([
    ['429 sans délai : une minute', 429, undefined, { waitMs: MINUTE }],
    ['429, délai en secondes', 429, '7', { waitMs: 7_000 }],
    ['429, délai nul', 429, '0', { waitMs: 0 }],
    ['429, date', 429, 'Wed, 16 Dec 2026 12:00:30 GMT', { waitMs: 30_000 }],
    ['429, date passée', 429, 'Wed, 16 Dec 2026 11:00:00 GMT', { waitMs: 0 }],
    ['429, délai illisible : une minute', 429, 'bientôt', { waitMs: MINUTE }],
    ['429, deux minutes : accepté', 429, '120', { waitMs: 120_000 }],
    ['429, plus de deux minutes : trop long', 429, '121', { waitMs: null }],
    ['503 avec délai', 503, '10', { waitMs: 10_000 }],
    ['503 sans délai : erreur ordinaire', 503, undefined, null],
    ['403 (vérification « êtes-vous humain ») : erreur ordinaire', 403, undefined, null],
    ['200', 200, undefined, null],
  ])('%s', (_case, status, retryAfter, expected) => {
    expect(temporaryRefusal(status, retryAfter, NOW)).toEqual(expected);
  });
});

/** Limiteur à horloge factice ; `visit` répond selon `answers`, la dernière réponse se répète. */
function setup() {
  let now = NOW;
  const waits: number[] = [];
  const limiter = createVisitLimiter({
    now: () => now,
    sleep: (ms) => {
      waits.push(ms);
      now += ms;
      return Promise.resolve();
    },
  });
  const visit = async (url: string, ...answers: ('ok' | 'refus' | 'trop long')[]) => {
    let calls = 0;
    const result = await limiter.run(url, (): Promise<Visit<string>> => {
      const answer = answers[Math.min(calls, answers.length - 1)] ?? 'ok';
      calls += 1;
      const waitMs = answer === 'trop long' ? null : MINUTE;
      return Promise.resolve({ result: answer, refusal: answer === 'ok' ? null : { waitMs } });
    });
    return { result, calls };
  };
  return { visit, waits, limiter, advance: (ms: number) => (now += ms) };
}

const A = 'https://a.exemple.fr/page';
const B = 'https://b.exemple.fr/';

describe('createVisitLimiter', () => {
  it('site sans limite : jamais ralenti', async () => {
    const { visit, waits } = setup();
    for (let i = 0; i < 20; i++) expect(await visit(A, 'ok')).toEqual({ result: 'ok', calls: 1 });
    expect(waits).toEqual([]);
  });

  it('refus, puis accord : une attente, un nouvel essai', async () => {
    const { visit, waits } = setup();
    expect(await visit(A, 'refus', 'ok')).toEqual({ result: 'ok', calls: 2 });
    expect(waits).toEqual([MINUTE]);
  });

  it('deux attentes au plus : le dernier refus est rendu', async () => {
    const { visit, waits } = setup();
    expect(await visit(A, 'refus')).toEqual({ result: 'refus', calls: 3 });
    expect(waits).toEqual([MINUTE, MINUTE]);
  });

  it('attente demandée trop longue : échec immédiat', async () => {
    const { visit, waits } = setup();
    expect(await visit(A, 'trop long')).toEqual({ result: 'trop long', calls: 1 });
    expect(waits).toEqual([]);
  });

  it('après un refus : cinq secondes entre deux chargements, temps déjà écoulé déduit', async () => {
    const { visit, waits, advance } = setup();
    await visit(A, 'refus', 'ok');
    waits.length = 0;
    await visit(A, 'ok');
    advance(2_000);
    await visit(A, 'ok');
    advance(10_000);
    await visit(A, 'ok');
    expect(waits).toEqual([5_000, 3_000]);
  });

  it('site fermé : ensuite un seul essai, sans nouvelle minute d’attente', async () => {
    const { visit, waits } = setup();
    await visit(A, 'refus');
    waits.length = 0;
    expect(await visit(A, 'refus')).toEqual({ result: 'refus', calls: 1 });
    expect(waits).toEqual([5_000]);
  });

  it('site rouvert : les attentes sont rétablies', async () => {
    const { visit, waits } = setup();
    await visit(A, 'refus');
    await visit(A, 'ok');
    waits.length = 0;
    expect(await visit(A, 'refus', 'ok')).toEqual({ result: 'ok', calls: 2 });
    expect(waits).toEqual([5_000, MINUTE]);
  });

  it('deux sites : indépendants', async () => {
    const { visit, waits } = setup();
    await visit(A, 'refus');
    waits.length = 0;
    await visit(B, 'ok');
    await visit(B, 'ok');
    expect(waits).toEqual([]);
  });

  it('erreur pendant la visite : transmise', async () => {
    const { limiter } = setup();
    await expect(limiter.run(A, () => Promise.reject(new Error('Panne')))).rejects.toThrow('Panne');
  });

  it('attente réelle : ne retient pas le processus qui s’arrête', async () => {
    const url = new URL('./visit-limiter.ts', import.meta.url).href;
    const script = `
      const { createVisitLimiter } = await import(${JSON.stringify(url)});
      void createVisitLimiter().run('https://a.exemple.fr/', async () => {
        console.log('visite');
        return { result: 0, refusal: { waitMs: 30000 } };
      });
    `;
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ['--input-type=module', '--eval', script],
      { timeout: 10_000 },
    );
    expect(stdout.trim()).toBe('visite');
  }, 15_000);
});
