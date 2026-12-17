import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { createFakeLlmClient, type FakeLlmResponse } from '../../llm/index.ts';
import { runEvalCommand, type EvalDeps } from './command.ts';
import { CORPUS } from './corpus.ts';

// Commande de mesure (spec 7.1, §15.4) : aucun appel payant sans demande explicite.

const KEY = 'cle-secrete-0123456789';
const answer = (...opinions: string[]): string =>
  JSON.stringify({
    items: opinions.map((opinion, i) => ({ id: `c-${i + 1}`, opinion, reason: `Vu ${i + 1}.` })),
  });

async function setup(responses: FakeLlmResponse[], overrides: Partial<EvalDeps> = {}) {
  const homeDir = await mkdtemp(join(tmpdir(), 'a11y-eval-'));
  onTestFinished(() => rm(homeDir, { recursive: true, force: true }));
  const out: string[] = [];
  const err: string[] = [];
  const client = createFakeLlmClient({ model: 'claude-opus-5-5', responses });
  const deps: EvalDeps = {
    env: { ANTHROPIC_API_KEY: KEY },
    homeDir,
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    createClient: () => client,
    scenarios: CORPUS.filter(({ id }) => id === 'liens'),
    ...overrides,
  };
  const run = (...argv: string[]) => runEvalCommand(argv, deps);
  return { run, client, homeDir, text: () => out.join('\n'), errors: () => err.join('\n') };
}

describe('sans --run : estimation seulement', () => {
  it('coût estimé, aucun appel, dit comment lancer la mesure', async () => {
    const { run, client, text } = await setup([]);
    expect(await run()).toBe(0);
    expect(client.requests).toEqual([]);
    expect(text()).toMatch(/Estimation.*1 demande.*2 images/s);
    expect(text()).toMatch(/\$/);
    expect(text()).toMatch(/--run --budget/);
  }, 30_000);

  it('possible sans clé', async () => {
    const { run } = await setup([], { env: {} });
    expect(await run()).toBe(0);
  }, 30_000);
});

describe('avec --run', () => {
  it('bilan, coût réel, avis en désaccord avec leur raison ; code 0 si les seuils sont tenus', async () => {
    const { run, text } = await setup([
      { text: answer('confirme', 'erreur_probable'), inputTokens: 100_000, outputTokens: 1000 },
    ]);
    expect(await run('--run', '--budget', '2')).toBe(0);
    expect(text()).toMatch(/Seuils : tenus/);
    expect(text()).toMatch(/0,42 \$/);
  }, 30_000);

  it('vrai défaut écarté : code 1, cas cité avec la raison donnée', async () => {
    const { run, text } = await setup([answer('erreur_probable', 'erreur_probable')]);
    expect(await run('--run', '--budget', '2')).toBe(1);
    expect(text()).toMatch(/liens.*link-in-text-block.*#tarifs.*Vu 1\./s);
  }, 30_000);

  it('--out : détail en JSON et images montrées', async () => {
    const { run, homeDir } = await setup([answer('confirme', 'indecis')]);
    const dir = join(homeDir, 'mesure');
    await run('--run', '--budget', '2', '--out', dir);
    const saved = JSON.parse(await readFile(join(dir, 'mesure.json'), 'utf8')) as {
      model: string;
      cases: unknown[];
    };
    expect(saved).toMatchObject({ model: 'claude-opus-5-5', score: { passed: false } });
    expect(saved.cases).toHaveLength(2);
    expect(await readdir(join(dir, 'liens/page-1/counter-check'))).toHaveLength(2);
  }, 30_000);

  it.each([
    ['sans plafond', ['--run'], /--budget/],
    ['plafond invalide', ['--run', '--budget', 'deux'], /--budget/],
    ['option inconnue', ['--vite'], /--vite/],
  ])('%s : code 2, aucun appel', async (_case, argv, message) => {
    const { run, client, errors } = await setup([]);
    expect(await run(...argv)).toBe(2);
    expect(errors()).toMatch(message);
    expect(client.requests).toEqual([]);
  });

  it('aucun fournisseur configuré : code 2', async () => {
    const { run, errors } = await setup([], { env: {} });
    expect(await run('--run', '--budget', '1')).toBe(2);
    expect(errors()).toMatch(/fournisseur/);
  });

  it('la clé n’est jamais affichée', async () => {
    const { run, text, errors } = await setup([answer('confirme', 'confirme')]);
    await run('--run', '--budget', '1');
    expect(text() + errors()).not.toContain(KEY);
  }, 30_000);
});
