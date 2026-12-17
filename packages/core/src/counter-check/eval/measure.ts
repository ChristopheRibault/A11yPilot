import type { BrowserContext } from 'playwright-core';
import { scopeArtifactStore, type ArtifactStore } from '../../artifacts/index.ts';
import type { CollectOptions } from '../../collect/index.ts';
import { createStandardDetectors, createStandardSampleDetectors } from '../../engine/index.ts';
import type { LlmGateway } from '../../llm/index.ts';
import type { Finding } from '../../model/index.ts';
import { loadRgaaReferential } from '../../referential/index.ts';
import { auditSample, type SampleAudit } from '../../sample/index.ts';
import { counterCheckSample } from '../counter-check.ts';
import { counterCheckRuleOf } from '../rules.ts';
import type { CorpusScenario } from './corpus.ts';
import type { CaseOutcome } from './score.ts';

// Mesure sur le corpus (spec 7.1, §15) : vrais détecteurs, puis contre-vérification.

export interface MeasuredCase extends CaseOutcome {
  scenario: string;
  page: string;
  selector: string | null;
  reason: string;
  images: string[];
}

export interface MeasureOptions {
  gateway: LlmGateway;
  scenarios: readonly CorpusScenario[];
  /** Adresse des fixtures, terminée par `/`. */
  baseUrl: string;
  /** Images montrées : `<scénario>/page-1/counter-check/…`. */
  artifacts: ArtifactStore;
  collect?: CollectOptions;
  onScenario?: (scenario: CorpusScenario, position: number, total: number) => void;
}

export interface Measure {
  cases: MeasuredCase[];
  warnings: string[];
}

/** Corpus en désaccord avec les détecteurs : constat attendu absent, ou constat sans réponse attendue. */
export class CorpusMismatchError extends Error {}

const CORPUS_PATH = 'counter-check/corpus/';
const FIRST_PAGE = 'page-1';

/** Constat produit, et sa place dans l'audit. */
interface Produced {
  page: string;
  detector: string;
  index: number;
  finding: Finding;
}

interface AuditedScenario {
  scenario: CorpusScenario;
  sample: SampleAudit;
  /** Constat de chaque cas, dans l'ordre du scénario. */
  produced: Produced[];
}

/** Ajoute à l'audit un constat que les détecteurs actuels ne produisent plus. */
function addOldFinding(sample: SampleAudit, pageId: string, finding: Finding): void {
  const audit = sample.pages.find(({ id }) => id === pageId)?.audit;
  if (audit?.ok !== true) return;
  const run = audit.runs.find(({ detector }) => detector === finding.detector);
  if (run?.outcome === 'succeeded') {
    run.result.findings.push(finding);
    return;
  }
  audit.runs.push({
    detector: finding.detector,
    detectorVersion: 'ancienne',
    criteria: [finding.criterion],
    startedAt: new Date().toISOString(),
    durationMs: 0,
    outcome: 'succeeded',
    result: { findings: [finding], notApplicable: [], warnings: [] },
  });
}

/** Constats de l'audit qui recevront un avis. */
function eligible(sample: SampleAudit): Produced[] {
  return sample.pages.flatMap(({ id: page, audit }) =>
    !audit.ok
      ? []
      : audit.runs.flatMap((run) =>
          run.outcome !== 'succeeded'
            ? []
            : run.result.findings.flatMap((finding, index) =>
                counterCheckRuleOf(finding) === null
                  ? []
                  : [{ page, detector: run.detector, index, finding }],
              ),
        ),
  );
}

const selectorOf = ({ evidence }: Finding): string | null =>
  evidence.find((item) => item.kind === 'element')?.selector ?? null;
const placeOf = (page: string, key: string, selector: string | null): string =>
  `${page}, ${key}, ${selector ?? 'page entière'}`;

/** Un constat par cas, un cas par constat ; sinon `CorpusMismatchError`. */
function matchCases(scenario: CorpusScenario, sample: SampleAudit): Produced[] {
  const found = new Map(
    eligible(sample).map((item) => {
      const { detector, finding, page } = item;
      return [placeOf(page, `${detector}/${finding.ruleId}`, selectorOf(finding)), item];
    }),
  );
  const produced = scenario.cases.map(({ page = FIRST_PAGE, key, selector }) => {
    const place = placeOf(page, key, selector);
    const item = found.get(place);
    if (item === undefined)
      throw new CorpusMismatchError(`${scenario.id} : constat attendu absent (${place}).`);
    found.delete(place);
    return item;
  });
  const [extra] = found.keys();
  if (extra !== undefined)
    throw new CorpusMismatchError(`${scenario.id} : constat sans réponse attendue (${extra}).`);
  return produced;
}

/** Audite les pages du scénario avec les seuls détecteurs de ses cas. */
async function auditScenario(
  context: BrowserContext,
  scenario: CorpusScenario,
  { baseUrl, collect }: MeasureOptions,
): Promise<AuditedScenario> {
  const wanted = new Set(
    scenario.cases.flatMap(({ key, finding }) =>
      finding === undefined ? [key.split('/')[0] ?? ''] : [],
    ),
  );
  const noAi = { kind: 'disabled', reason: '', notice: '' } as const;
  const sample = await auditSample(
    context,
    { pages: scenario.pages.map((page) => ({ url: `${baseUrl}${CORPUS_PATH}${page}` })) },
    {
      detectors: createStandardDetectors(noAi).filter(({ id }) => wanted.has(id)),
      sampleDetectors: createStandardSampleDetectors().filter(({ id }) => wanted.has(id)),
      referential: loadRgaaReferential('4.1.2'),
      ...(collect === undefined ? {} : { collect }),
    },
  );
  for (const { page = FIRST_PAGE, finding } of scenario.cases)
    if (finding !== undefined) addOldFinding(sample, page, finding);
  return { scenario, sample, produced: matchCases(scenario, sample) };
}

/** Tout le corpus est audité et contrôlé avant la première demande : un écart ne coûte rien. */
export async function measureCounterCheck(
  context: BrowserContext,
  options: MeasureOptions,
): Promise<Measure> {
  const { gateway, scenarios, artifacts, collect, onScenario } = options;
  const audited: AuditedScenario[] = [];
  for (const scenario of scenarios) audited.push(await auditScenario(context, scenario, options));

  const cases: MeasuredCase[] = [];
  const warnings: string[] = [];
  for (const [position, { scenario, sample, produced }] of audited.entries()) {
    onScenario?.(scenario, position + 1, audited.length);
    const result = await counterCheckSample(context, sample, {
      gateway,
      referential: loadRgaaReferential('4.1.2'),
      captures: true,
      artifacts: scopeArtifactStore(artifacts, scenario.id),
      ...(collect === undefined ? {} : { collect }),
    });
    warnings.push(...result.warnings.map((warning) => `${scenario.id} : ${warning}`));
    for (const [index, { key, selector, truth, milestone }] of scenario.cases.entries()) {
      const place = produced[index];
      const given = result.pages
        .find(({ id }) => id === place?.page)
        ?.opinions.find((o) => o.detector === place?.detector && o.index === place.index);
      cases.push({
        scenario: scenario.id,
        page: place?.page ?? FIRST_PAGE,
        key,
        selector,
        truth,
        ...(milestone === undefined ? {} : { milestone }),
        opinion: given?.opinion ?? null,
        reason: given?.reason ?? '',
        images: given?.images ?? [],
      });
    }
  }
  return { cases, warnings };
}
