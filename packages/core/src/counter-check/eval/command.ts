import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { createDirectoryArtifactStore, createMemoryArtifactStore } from '../../artifacts/index.ts';
import { createAuditContext } from '../../collect/index.ts';
import { setupAi, type EngineEnv } from '../../engine/index.ts';
import {
  KNOWN_MODEL_PRICES,
  type LlmClient,
  type LlmClientConfig,
  type LlmGateway,
} from '../../llm/index.ts';
import { startFixtureServer } from '../../test-support/browser/fixture-server.ts';
import { CORPUS, type CorpusScenario } from './corpus.ts';
import { createEstimatingGateway } from './estimate.ts';
import { measureCounterCheck, type Measure, type MeasuredCase } from './measure.ts';
import { formatScore, scoreEval } from './score.ts';

// `pnpm eval:counter-check` (spec 7.1, §15.4) : hors de la suite de tests.

export interface EvalDeps {
  env: EngineEnv;
  homeDir: string;
  out: (line: string) => void;
  err: (line: string) => void;
  createClient: (config: LlmClientConfig) => LlmClient;
  /** Défaut : le corpus entier. */
  scenarios?: readonly CorpusScenario[];
}

interface EvalOptions {
  run: boolean;
  budgetUsd: number;
  outDir: string | null;
}

const FIXTURES_DIR = fileURLToPath(new URL('../../../../../fixtures/pages/', import.meta.url));
const DEFAULT_MODEL = 'claude-opus-5-5';
const USAGE =
  'Usage : pnpm eval:counter-check [--run --budget <dollars>] [--out <dossier>] (sans --run : estimation seulement)';

class UsageError extends Error {}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const dollars = (value: number) => `${value.toFixed(2).replace('.', ',')} $`;
const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`;

function parseOptions(argv: readonly string[]): EvalOptions {
  let values: { run?: boolean; budget?: string; out?: string };
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: { run: { type: 'boolean' }, budget: { type: 'string' }, out: { type: 'string' } },
    }));
  } catch (error) {
    throw new UsageError(messageOf(error));
  }
  const budget = (values.budget ?? '').replace(',', '.');
  if (values.run === true && !(/^\d+(\.\d+)?$/.test(budget) && Number(budget) > 0))
    throw new UsageError('--run demande un plafond de dépense : --budget <dollars>.');
  return {
    run: values.run === true,
    budgetUsd: Number(budget),
    outDir: values.out === undefined ? null : resolve(values.out),
  };
}

/** Dossier absent ou vide : une mesure n'en remplace jamais une autre. */
async function prepareOutDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  if ((await readdir(dir)).length > 0) throw new UsageError(`--out : dossier non vide (${dir}).`);
}

/** Navigateur et pages du corpus, en local ; fermés quelle que soit l'issue. */
async function measure(gateway: LlmGateway, outDir: string | null, deps: EvalDeps) {
  const server = await startFixtureServer(FIXTURES_DIR);
  try {
    const browser = await chromium.launch();
    try {
      deps.err('Audit des pages du corpus…');
      return await measureCounterCheck(await createAuditContext(browser), {
        gateway,
        scenarios: deps.scenarios ?? CORPUS,
        baseUrl: server.baseUrl,
        artifacts:
          outDir === null ? createMemoryArtifactStore() : createDirectoryArtifactStore(outDir),
        onScenario: ({ id }, position, total) => deps.err(`Scénario ${position}/${total} : ${id}`),
      });
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
}

async function estimateOnly(deps: EvalDeps): Promise<void> {
  const model = deps.env['A11Y_LLM_MODEL'] || DEFAULT_MODEL;
  const price = KNOWN_MODEL_PRICES[model];
  const { gateway, estimate } = createEstimatingGateway(
    model,
    price ?? { inputPerMTok: 0, outputPerMTok: 0 },
  );
  const { cases, warnings } = await measure(gateway, null, deps);
  for (const warning of warnings) deps.err(warning);
  const { requests, images, inputTokens, outputTokens, costUsd } = estimate();
  const cost = price === undefined ? 'prix du modèle inconnu' : `environ ${dollars(costUsd)}`;
  const tokens = (count: number) => count.toLocaleString('fr-FR');
  deps.out(`Estimation avec ${model} : ${cost}`);
  deps.out(
    `${plural(cases.length, 'constat')}, ${plural(requests, 'demande')}, ${plural(images, 'image')}, ` +
      `${tokens(inputTokens)} jetons envoyés et ${tokens(outputTokens)} reçus.`,
  );
  deps.out('Aucun appel n’a été fait. Pour lancer la mesure : --run --budget <dollars>');
}

/** Avis contraire à la réponse attendue. */
const contradicts = ({ truth, opinion }: MeasuredCase): boolean =>
  opinion === (truth === 'defect' ? 'erreur_probable' : 'confirme');

function reportMeasure({ cases, warnings }: Measure, deps: EvalDeps): boolean {
  const score = scoreEval(cases);
  for (const line of formatScore(score)) deps.out(line);
  const wrong = cases.filter(contradicts);
  if (wrong.length > 0) deps.out('\nAvis contraires à la réponse attendue :');
  for (const { scenario, page, key, selector, truth, reason } of wrong) {
    const expected = truth === 'defect' ? 'vrai défaut écarté' : 'erreur de l’outil confirmée';
    deps.out(`- ${scenario}, ${page}, ${key}, ${selector ?? 'page entière'} : ${expected}`);
    deps.out(`  ${reason}`);
  }
  for (const warning of warnings) deps.err(warning);
  return score.passed;
}

async function runMeasure({ budgetUsd, outDir }: EvalOptions, deps: EvalDeps): Promise<number> {
  const ai = setupAi({ enabled: true, cache: true, budgetUsd }, deps.env, {
    homeDir: deps.homeDir,
    createClient: deps.createClient,
  });
  if (ai.kind === 'disabled') throw new UsageError(ai.notice);
  if (ai.kind === 'invalid') throw new UsageError(ai.message);
  if (outDir !== null) await prepareOutDir(outDir);

  const { gateway, budget } = ai;
  const result = await measure(gateway, outDir, deps);
  const passed = reportMeasure(result, deps);
  deps.out(`Coût : ${dollars(budget.spentUsd)} (plafond ${dollars(budget.maxUsd)})`);
  if (outDir !== null) {
    const saved = { model: gateway.model, spentUsd: budget.spentUsd, ...result };
    const json = JSON.stringify({ ...saved, score: scoreEval(result.cases) }, null, 2);
    await writeFile(join(outDir, 'mesure.json'), `${json}\n`);
    deps.out(`Détail : ${outDir}`);
  }
  return passed ? 0 : 1;
}

/** Code de sortie : 0 seuils tenus (ou estimation faite), 1 seuils non tenus, 2 usage, 3 erreur. */
export async function runEvalCommand(argv: readonly string[], deps: EvalDeps): Promise<number> {
  try {
    const options = parseOptions(argv);
    if (options.run) return await runMeasure(options, deps);
    await estimateOnly(deps);
    return 0;
  } catch (error) {
    deps.err(messageOf(error));
    if (!(error instanceof UsageError)) return 3;
    deps.err(USAGE);
    return 2;
  }
}
