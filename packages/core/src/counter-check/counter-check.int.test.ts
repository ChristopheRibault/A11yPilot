import { describe, expect, it, onTestFinished } from 'vitest';
import { createMemoryArtifactStore } from '../artifacts/index.ts';
import {
  LlmError,
  createFakeLlmClient,
  createLlmBudget,
  createLlmGateway,
  type FakeLlmResponse,
} from '../llm/index.ts';
import type { Detector, Finding } from '../model/index.ts';
import { loadRgaaReferential } from '../referential/index.ts';
import { auditSample } from '../sample/index.ts';
import { fixtureUrl, newGuardedContext } from '../test-support/browser/index.ts';
import { reviewFinding } from './counter-check.fixture.ts';
import { counterCheckSample, type CounterCheckOptions } from './counter-check.ts';

// Contre-vérification d'un audit terminé (spec 7.1, §3, §6 et §7) : client IA factice.

const referential = loadRgaaReferential('4.1.2');
const PAGE = 'counter-check/page.html';

const HEADING = reviewFinding('axe/heading-order', '#saut');
const LANDMARK = reviewFinding('axe/landmark-unique', '#region-1', { criterion: '9.2' });
const LINK = reviewFinding('axe/link-in-text-block', '#lien', { criterion: '10.6' });

const answer = (...opinions: string[]): string =>
  JSON.stringify({
    items: opinions.map((opinion, i) => ({ id: `c-${i + 1}`, opinion, reason: `Vu : ${i + 1}.` })),
  });

/** Audite des pages avec un faux détecteur `axe` qui rend `findings`, puis prépare la suite. */
async function audited(
  findings: Finding[],
  responses: FakeLlmResponse[],
  options: Partial<CounterCheckOptions> & { paths?: string[]; budgetUsd?: number } = {},
) {
  const { paths = [PAGE], budgetUsd = 1, ...overrides } = options;
  const { context } = await newGuardedContext();
  onTestFinished(() => context.close());
  const axe: Detector = {
    id: 'axe',
    version: '1.0.0',
    kind: 'static',
    criteria: ['9.1', '9.2', '10.6'],
    run: () => Promise.resolve({ findings, notApplicable: [], warnings: [] }),
  };
  const artifacts = createMemoryArtifactStore();
  const collect = { settleMs: 0 };
  const sample = await auditSample(
    context,
    { pages: paths.map((path) => ({ url: fixtureUrl(path) })) },
    { detectors: [axe], referential, collect, artifacts },
  );
  const loads: string[] = [];
  context.on('request', (request) => {
    if (request.isNavigationRequest()) loads.push(request.url());
  });
  const client = createFakeLlmClient({ responses });
  const gateway = createLlmGateway(client, {
    budget: createLlmBudget(budgetUsd),
    pricing: { 'fake-model': { inputPerMTok: 1, outputPerMTok: 1 } },
    maxAttempts: 1,
  });
  const run = () =>
    counterCheckSample(context, sample, {
      gateway,
      referential,
      captures: true,
      artifacts,
      collect,
      ...overrides,
    });
  return { sample, client, artifacts, context, loads, run };
}

describe('avis', () => {
  it('une demande par règle, un avis par constat, rattaché à son rang', async () => {
    const certain: Finding = { ...HEADING, level: 'certain' };
    const { run, client, loads } = await audited(
      [certain, LANDMARK, HEADING, reviewFinding('axe/color-contrast', '#lien'), HEADING],
      [answer('confirme'), answer('erreur_probable', 'indecis')],
    );
    const { pages, warnings } = await run();
    expect(warnings).toEqual([]);
    const base = { detector: 'axe', images: [], model: 'fake-model' };
    expect(pages).toEqual([
      {
        id: 'page-1',
        opinions: [
          { ...base, index: 1, opinion: 'confirme', reason: 'Vu : 1.' },
          { ...base, index: 2, opinion: 'erreur_probable', reason: 'Vu : 1.' },
          { ...base, index: 4, opinion: 'indecis', reason: 'Vu : 2.' },
        ],
      },
    ]);
    expect(client.requests).toHaveLength(2);
    expect(loads).toHaveLength(2);
  });

  it('pages dans l’ordre ; page non auditable ou sans constat à vérifier : absente', async () => {
    const { run } = await audited([HEADING], [answer('confirme'), answer('confirme')], {
      paths: [PAGE, 'absente.html', PAGE],
    });
    expect((await run()).pages.map(({ id }) => id)).toEqual(['page-1', 'page-3']);
  });

  it('images montrées à l’IA gardées parmi les preuves', async () => {
    const { run, client, artifacts } = await audited([LINK], [answer('confirme')]);
    const { pages } = await run();
    const images = pages[0]?.opinions[0]?.images ?? [];
    expect(images).toEqual(['page-1/counter-check/link-in-text-block-1.png']);
    const [sent] = client.requests[0]?.images ?? [];
    expect(await artifacts.get(images[0] ?? '')).toEqual(sent?.data);
  });

  it('l’audit reçu n’est pas modifié : mêmes constats, mêmes verdicts', async () => {
    const { run, sample } = await audited(
      [HEADING, LINK],
      [answer('erreur_probable'), answer('erreur_probable')],
    );
    const before = structuredClone(sample);
    await run();
    expect(sample).toEqual(before);
  });

  it('pages de travail fermées', async () => {
    const { run, context } = await audited([HEADING], [answer('confirme')]);
    await run();
    expect(context.pages()).toEqual([]);
  });
});

describe('sans l’option d’envoi de captures (spec 7.1, §7)', () => {
  it('titres et régions seulement, aucune image, aucune page chargée pour le reste', async () => {
    const { run, client, loads } = await audited(
      [HEADING, LINK, LANDMARK],
      [answer('confirme'), answer('confirme')],
      { captures: false },
    );
    const { pages } = await run();
    expect(pages[0]?.opinions.map(({ index }) => index)).toEqual([0, 2]);
    expect(client.requests).toHaveLength(2);
    for (const request of client.requests) expect(request.images ?? []).toEqual([]);
    expect(loads).toHaveLength(2);
  });
});

describe('échecs : jamais d’exception, constats sans avis (spec 7.1, §6)', () => {
  it('une règle en échec n’empêche pas la suivante', async () => {
    const { run } = await audited(
      [HEADING, LANDMARK],
      [new LlmError('bad_request', 'Images refusées.'), answer('confirme')],
    );
    const { pages, warnings } = await run();
    expect(pages[0]?.opinions.map(({ index }) => index)).toEqual([1]);
    expect(warnings).toEqual([expect.stringMatching(/page-1.*heading-order.*Images refusées/)]);
  });

  it.each([
    ['plafond atteint', [{ text: answer('confirme'), inputTokens: 2_000_000 }]],
    ['clé refusée', [new LlmError('auth', 'Clé refusée.')]],
  ])('%s : arrêt, plus aucune page chargée', async (_case, responses) => {
    const { run, client, loads } = await audited([HEADING, LANDMARK, LINK], responses);
    const { warnings } = await run();
    expect(client.requests).toHaveLength(1);
    expect(loads.length).toBeLessThanOrEqual(2);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/arrêtée/);
  });

  it('dossier trop long à constituer : avertissement, aucune demande', async () => {
    const { run, client } = await audited([LINK], [answer('confirme')], { dossierTimeoutMs: 1 });
    const { pages, warnings } = await run();
    expect(pages).toEqual([]);
    expect(warnings).toEqual([expect.stringMatching(/link-in-text-block.*Délai dépassé/)]);
    expect(client.requests).toEqual([]);
  });

  it('page qui ne se charge plus : avertissement', async () => {
    const { run, context } = await audited([HEADING], []);
    await context.route('**/page.html', (route) => route.fulfill({ status: 500, body: '' }));
    const { pages, warnings } = await run();
    expect(pages).toEqual([]);
    expect(warnings).toEqual([expect.stringMatching(/page-1.*heading-order/)]);
  });

  it('élément disparu : indécis, sans appel', async () => {
    const { run, client } = await audited([reviewFinding('axe/link-in-text-block', '#parti')], []);
    const { pages } = await run();
    expect(pages[0]?.opinions).toMatchObject([{ opinion: 'indecis', images: [] }]);
    expect(client.requests).toEqual([]);
  });

  it('aucun constat à vérifier : rien n’est chargé ni demandé', async () => {
    const { run, client, loads } = await audited([], []);
    expect(await run()).toEqual({ pages: [], warnings: [] });
    expect([client.requests, loads]).toEqual([[], []]);
  });
});

describe('pages comparées (spec 7.1, §15.1)', () => {
  const ACCUEIL = 'counter-check/corpus/site-accueil.html';
  const FAMILLE = 'counter-check/corpus/site-famille.html';
  const moved = (pageId: string) =>
    reviewFinding(
      'site-consistency/navigation-moved',
      'body > header:nth-of-type(1) > nav:nth-of-type(1)',
      { criterion: '12.2', message: `Le bloc n’est pas à la même place que sur ${pageId}.` },
    );

  /** Deux pages auditées sans constat, puis le constat ajouté à la deuxième. */
  async function comparing(pageId: string, responses: FakeLlmResponse[]) {
    const setup = await audited([], responses, { paths: [ACCUEIL, FAMILLE] });
    const second = setup.sample.pages[1]?.audit;
    if (second?.ok !== true) throw new Error('page non auditée');
    const [run] = second.runs;
    if (run?.outcome !== 'succeeded') throw new Error('détecteur en échec');
    second.runs.push({
      ...run,
      detector: 'site-consistency',
      result: { findings: [moved(pageId)], notApplicable: [], warnings: [] },
    });
    return setup;
  }

  it('charge la page citée par le constat, puis ferme les deux', async () => {
    const { run, client, loads, context } = await comparing('page-1', [answer('erreur_probable')]);
    const { pages, warnings } = await run();
    expect(warnings).toEqual([]);
    expect(loads).toEqual([fixtureUrl(FAMILLE), fixtureUrl(ACCUEIL)]);
    expect(client.requests[0]?.images).toHaveLength(2);
    expect(pages).toMatchObject([
      { id: 'page-2', opinions: [{ detector: 'site-consistency', opinion: 'erreur_probable' }] },
    ]);
    expect(context.pages()).toEqual([]);
  });

  it('page citée absente de l’audit : avertissement, aucune demande', async () => {
    const { run, client, context } = await comparing('page-7', []);
    const { pages, warnings } = await run();
    expect(pages).toEqual([]);
    expect(warnings).toEqual([expect.stringMatching(/navigation-moved.*page-7/)]);
    expect(client.requests).toEqual([]);
    expect(context.pages()).toEqual([]);
  });
});
