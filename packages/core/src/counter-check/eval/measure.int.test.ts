import { describe, expect, it, onTestFinished } from 'vitest';
import { createMemoryArtifactStore } from '../../artifacts/index.ts';
import {
  LlmError,
  createFakeLlmClient,
  createLlmBudget,
  createLlmGateway,
  type FakeLlmResponse,
} from '../../llm/index.ts';
import { fixtureUrl, newGuardedContext } from '../../test-support/browser/index.ts';
import { CORPUS, type CorpusScenario } from './corpus.ts';
import { createEstimatingGateway } from './estimate.ts';
import { CorpusMismatchError, measureCounterCheck } from './measure.ts';

// Mesure sur le corpus (spec 7.1, §15.3) : vrais détecteurs, client IA factice.

const scenario = (id: string): CorpusScenario => {
  const found = CORPUS.find((item) => item.id === id);
  if (found === undefined) throw new Error(`Scénario absent : ${id}`);
  return found;
};
const answer = (...opinions: string[]): string =>
  JSON.stringify({
    items: opinions.map((opinion, i) => ({ id: `c-${i + 1}`, opinion, reason: `Vu ${i + 1}.` })),
  });

async function measure(scenarios: CorpusScenario[], responses: FakeLlmResponse[]) {
  const { context } = await newGuardedContext();
  onTestFinished(() => context.close());
  const client = createFakeLlmClient({ responses });
  const gateway = createLlmGateway(client, {
    budget: createLlmBudget(1),
    pricing: { 'fake-model': { inputPerMTok: 1, outputPerMTok: 1 } },
    maxAttempts: 1,
  });
  const artifacts = createMemoryArtifactStore();
  const options = { gateway, scenarios, baseUrl: fixtureUrl(''), artifacts };
  const run = () => measureCounterCheck(context, { ...options, collect: { settleMs: 0 } });
  return { client, artifacts, run };
}

describe('le corpus et les détecteurs sont d’accord', () => {
  // Chaque constat attendu est produit, chaque constat produit a sa réponse attendue ; aucun appel.
  it.each(CORPUS.map((item) => [item.id, item] as const))(
    '%s',
    async (_id, item) => {
      const { context } = await newGuardedContext();
      onTestFinished(() => context.close());
      const { gateway } = createEstimatingGateway('modele', { inputPerMTok: 1, outputPerMTok: 1 });
      const { cases, warnings } = await measureCounterCheck(context, {
        gateway,
        scenarios: [item],
        baseUrl: fixtureUrl(''),
        artifacts: createMemoryArtifactStore(),
      });
      expect(warnings).toEqual([]);
      expect(cases.map(({ key, selector }) => [key, selector])).toEqual(
        item.cases.map(({ key, selector }) => [key, selector]),
      );
      // « Élément introuvable » voudrait dire que l'IA ne verrait rien.
      expect(cases.filter(({ reason }) => /introuvable/.test(reason))).toEqual([]);
      expect(cases.map(({ opinion }) => opinion)).toEqual(item.cases.map(() => 'indecis'));
    },
    60_000,
  );
});

describe('mesure', () => {
  it('avis, raison et images rattachés au bon cas', async () => {
    const { run, artifacts } = await measure(
      [scenario('liens')],
      [answer('confirme', 'erreur_probable')],
    );
    const { cases } = await run();
    expect(cases).toEqual([
      {
        scenario: 'liens',
        page: 'page-1',
        key: 'axe/link-in-text-block',
        selector: '#tarifs',
        truth: 'defect',
        opinion: 'confirme',
        reason: 'Vu 1.',
        images: ['liens/page-1/counter-check/link-in-text-block-1.png'],
      },
      expect.objectContaining({ selector: '#carte', opinion: 'erreur_probable' }),
    ]);
    const [ref = ''] = cases[0]?.images ?? [];
    expect((await artifacts.get(ref)).length).toBeGreaterThan(100);
  }, 30_000);

  it('constat d’une ancienne version ajouté et reconnu comme erreur du Jalon D', async () => {
    const { run, client } = await measure([scenario('arrivee')], [answer('erreur_probable')]);
    const { cases } = await run();
    expect(cases).toMatchObject([{ milestone: true, opinion: 'erreur_probable' }]);
    expect(client.requests[0]?.user).toContain('tour complet');
  }, 30_000);

  it('appel en échec : sans avis, avertissement qui nomme le scénario', async () => {
    const { run } = await measure([scenario('liens')], [new LlmError('server', 'Panne.')]);
    const { cases, warnings } = await run();
    expect(cases.map(({ opinion }) => opinion)).toEqual([null, null]);
    expect(warnings).toEqual([expect.stringMatching(/liens.*Panne/)]);
  }, 30_000);

  it.each([
    [
      'attendu mais jamais produit',
      (cases: CorpusScenario['cases']) => [...cases, { ...cases[0], selector: '#absent' }],
      /#absent/,
    ],
    [
      'produit mais sans réponse attendue',
      (cases: CorpusScenario['cases']) => cases.slice(0, 1),
      /#carte/,
    ],
  ])(
    'constat %s : erreur, aucun appel',
    async (_case, change, message) => {
      const liens = scenario('liens');
      const changed = { ...liens, cases: change(liens.cases) as CorpusScenario['cases'] };
      const { run, client } = await measure([changed], [answer('confirme', 'confirme')]);
      const error: unknown = await run().catch((reason: unknown) => reason);
      expect(error).toBeInstanceOf(CorpusMismatchError);
      expect(String(error)).toMatch(message);
      expect(client.requests).toEqual([]);
    },
    30_000,
  );
});
