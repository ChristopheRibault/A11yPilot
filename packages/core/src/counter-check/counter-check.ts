import type { BrowserContext, Page } from 'playwright-core';
import { scopeArtifactStore, type ArtifactStore } from '../artifacts/index.ts';
import {
  createVisitLimiter,
  loadPage,
  type CollectOptions,
  type VisitLimiter,
} from '../collect/index.ts';
import type { LlmFailureKind, LlmGateway } from '../llm/index.ts';
import type { Finding } from '../model/index.ts';
import type { RgaaReferential } from '../referential/index.ts';
import type { SampleAudit, SamplePageAudit } from '../sample/index.ts';
import { buildDossier, type Dossier } from './dossier.ts';
import { COUNTER_CHECK_RESPONSE_SCHEMA, opinionsFrom, type Opinion } from './opinions.ts';
import { buildCounterCheckRequest } from './request.ts';
import { TEXT_DOSSIERS, counterCheckRuleOf, type CounterCheckRule } from './rules.ts';

// Contre-vérification d'un audit terminé (spec 7.1, §3).

export interface FindingOpinion {
  /** Constat concerné : détecteur, et rang dans les constats de son exécution. */
  detector: string;
  index: number;
  opinion: Opinion;
  reason: string;
  /** Images montrées à l'IA pour ce constat (références de l'entrepôt). */
  images: string[];
  model: string;
}

export interface CounterCheckOptions {
  gateway: LlmGateway;
  referential: RgaaReferential;
  /** Envoi de captures permis. `false` : dossiers de texte seulement. */
  captures: boolean;
  /** Entrepôt de l'audit : `page-1/counter-check/…`. */
  artifacts: ArtifactStore;
  collect?: CollectOptions;
  visits?: VisitLimiter;
  /** Délai de constitution d'un dossier, en millisecondes. Défaut : 60 000. */
  dossierTimeoutMs?: number;
}

export interface CounterCheckResult {
  /** Pages qui ont au moins un avis. */
  pages: { id: string; opinions: FindingOpinion[] }[];
  warnings: string[];
}

const DEFAULT_DOSSIER_TIMEOUT_MS = 60_000;
/** Constats au plus dans une demande. */
const MAX_FINDINGS_PER_REQUEST = 10;
/** Échecs qui se répéteraient à chaque demande. */
const STOPPING_FAILURES: ReadonlySet<LlmFailureKind> = new Set(['budget_exceeded', 'auth']);

/** Constats d'une page pour une même règle. */
interface RuleGroup {
  detector: string;
  ruleId: string;
  rule: CounterCheckRule;
  findings: { finding: Finding; index: number }[];
}

/** Constats à contre-vérifier d'une page, par règle, dans l'ordre des exécutions. */
function ruleGroups(page: SamplePageAudit, captures: boolean): RuleGroup[] {
  if (!page.audit.ok) return [];
  const groups = new Map<string, RuleGroup>();
  for (const run of page.audit.runs) {
    if (run.outcome !== 'succeeded') continue;
    for (const [index, finding] of run.result.findings.entries()) {
      const rule = counterCheckRuleOf(finding);
      if (rule === null || (!captures && !TEXT_DOSSIERS.has(rule.dossier))) continue;
      const key = `${run.detector}/${finding.ruleId}`;
      const group = groups.get(key) ?? {
        detector: run.detector,
        ruleId: finding.ruleId,
        rule,
        findings: [],
      };
      group.findings.push({ finding, index });
      groups.set(key, group);
    }
  }
  return [...groups.values()];
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Dossier sur une page neuve, et sur celle que cite un constat qui compare deux pages. Toutes sont
 * fermées ensuite, quelle que soit l'issue ; échec : exception.
 */
async function dossierOnCleanPage(
  context: BrowserContext,
  url: string,
  group: RuleGroup,
  options: {
    collect: CollectOptions;
    timeoutMs: number;
    /** Adresse d'une page de l'audit ; `undefined` : absente ou non auditée. */
    urlOf: (pageId: string) => string | undefined;
  },
): Promise<Dossier> {
  const opened: Page[] = [];
  const controller = new AbortController();
  const open = async (address: string): Promise<Page> => {
    const page = await context.newPage();
    // Délai dépassé pendant l'ouverture : personne d'autre ne fermerait cette page.
    if (controller.signal.aborted) {
      await page.close();
      throw new Error('Dossier abandonné.');
    }
    opened.push(page);
    const loaded = await loadPage(page, address, options.collect);
    if (!loaded.ok) throw new Error(loaded.error.message);
    return page;
  };
  const openCompared = (pageId: string): Promise<Page> => {
    const address = options.urlOf(pageId);
    if (address === undefined) throw new Error(`Page comparée absente de l'audit : ${pageId}.`);
    return open(address);
  };
  let timer: NodeJS.Timeout | undefined;
  try {
    const page = await open(url);
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`Délai dépassé : ${options.timeoutMs.toLocaleString('fr-FR')} ms.`));
      }, options.timeoutMs);
    });
    const findings = group.findings.map(({ finding }) => finding);
    const dossier = buildDossier(page, group.rule.dossier, findings, openCompared);
    return await Promise.race([dossier, timeout]);
  } finally {
    clearTimeout(timer);
    controller.abort();
    await Promise.all(opened.map((page) => page.close()));
  }
}

/** Garde les images montrées ; rend la référence de chacune, par identifiant. */
async function storeImages(
  artifacts: ArtifactStore,
  ruleId: string,
  dossier: Dossier,
): Promise<Map<string, string>> {
  const refs = new Map<string, string>();
  for (const [index, { id, data }] of dossier.images.entries())
    refs.set(id, await artifacts.put(`counter-check/${ruleId}-${index + 1}.png`, data));
  return refs;
}

type GroupOutcome = { opinions: FindingOpinion[]; warnings: string[]; stop?: string };

/** Dossier, demande et avis d'une règle ; un échec est une exception, sauf ceux qui arrêtent tout. */
async function checkGroup(
  group: RuleGroup,
  dossier: Dossier,
  options: CounterCheckOptions,
  artifacts: ArtifactStore,
): Promise<GroupOutcome> {
  const { gateway, referential } = options;
  const findings = group.findings.map(({ finding }) => finding);
  const request = buildCounterCheckRequest({ rule: group.rule, findings, dossier, referential });
  let response = null;
  let model = gateway.model;
  let warnings: string[] = [];
  let refs = new Map<string, string>();
  if (request !== null) {
    const answer = await gateway.ask({ ...request, schema: COUNTER_CHECK_RESPONSE_SCHEMA });
    if (!answer.ok) {
      if (!STOPPING_FAILURES.has(answer.error.kind)) throw new Error(answer.error.message);
      return { opinions: [], warnings: answer.warnings, stop: answer.error.message };
    }
    response = answer.value;
    model = answer.calls.at(-1)?.model ?? model;
    warnings = answer.warnings;
    refs = await storeImages(artifacts, group.ruleId, dossier);
  }
  const opinions = opinionsFrom(dossier, response).flatMap((opinion, i): FindingOpinion[] => {
    const concerned = group.findings[i];
    const item = dossier.items[i];
    if (concerned === undefined || item === undefined) return [];
    const shown = item.missing ? [] : [...dossier.sharedImages, ...item.images];
    const images = shown.flatMap((id) => refs.get(id) ?? []);
    return [{ detector: group.detector, index: concerned.index, ...opinion, images, model }];
  });
  return { opinions, warnings };
}

/** Avis sur les constats « à vérifier » ; l'audit reçu n'est pas modifié, jamais d'exception. */
export async function counterCheckSample(
  context: BrowserContext,
  sample: SampleAudit,
  options: CounterCheckOptions,
): Promise<CounterCheckResult> {
  const { captures, dossierTimeoutMs: timeoutMs = DEFAULT_DOSSIER_TIMEOUT_MS } = options;
  const collect = { ...options.collect, visits: options.visits ?? createVisitLimiter() };
  const pages: CounterCheckResult['pages'] = [];
  const warnings: string[] = [];
  let stopped = false;
  const urlOf = (pageId: string): string | undefined => {
    const audit = sample.pages.find(({ id }) => id === pageId)?.audit;
    return audit?.ok === true ? audit.snapshot.finalUrl : undefined;
  };

  for (const samplePage of sample.pages) {
    if (stopped || !samplePage.audit.ok) continue;
    const { id, audit } = samplePage;
    const artifacts = scopeArtifactStore(options.artifacts, id);
    const order = new Map(audit.runs.map((run, index) => [run.detector, index]));
    const opinions: FindingOpinion[] = [];
    for (const full of ruleGroups(samplePage, captures)) {
      const group = { ...full, findings: full.findings.slice(0, MAX_FINDINGS_PER_REQUEST) };
      const where = `${id}, règle ${group.ruleId}`;
      const left = full.findings.length - group.findings.length;
      if (left > 0) warnings.push(`Contre-vérification, ${where} : ${left} constat(s) sans avis.`);
      try {
        // Une règle après l'autre : même navigateur, même plafond de dépense.
        const dossier = await dossierOnCleanPage(context, audit.snapshot.finalUrl, group, {
          collect,
          timeoutMs,
          urlOf,
        }); // NOSONAR
        const outcome = await checkGroup(group, dossier, options, artifacts); // NOSONAR
        opinions.push(...outcome.opinions);
        warnings.push(...outcome.warnings);
        if (outcome.stop !== undefined) {
          warnings.push(`Contre-vérification arrêtée (${where}) : ${outcome.stop}`);
          stopped = true;
          break;
        }
      } catch (error) {
        warnings.push(`Contre-vérification impossible (${where}) : ${messageOf(error)}`);
      }
    }
    const rank = ({ detector }: FindingOpinion) => order.get(detector) ?? 0;
    opinions.sort((a, b) => rank(a) - rank(b) || a.index - b.index);
    if (opinions.length > 0) pages.push({ id, opinions });
  }
  return { pages, warnings };
}
