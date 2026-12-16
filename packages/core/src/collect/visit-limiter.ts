import { setTimeout as delay } from 'node:timers/promises';

/** Refus temporaire d'un site : attente avant un nouvel essai, `null` si elle est trop longue. */
export interface TemporaryRefusal {
  waitMs: number | null;
}

export interface Visit<T> {
  result: T;
  /** `null` : la visite n'a pas été refusée. */
  refusal: TemporaryRefusal | null;
}

/** Chargements d'un audit, au rythme accepté par chaque site (spec 2.10, §3). */
export interface VisitLimiter {
  /** Visite `url`, attend et réessaie après un refus temporaire ; rend le dernier résultat. */
  run<T>(url: string, visit: () => Promise<Visit<T>>): Promise<T>;
}

export interface VisitLimiterOptions {
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/** Sans délai indiqué par le site : mesuré sur w3.org, l'accès revient après une minute environ. */
const DEFAULT_WAIT_MS = 60_000;
const MAX_WAIT_MS = 120_000;
const MAX_WAITS = 2;
/** Entre deux chargements d'un site qui a déjà refusé une visite. */
const SPACING_MS = 5_000;

/** Attente demandée par `Retry-After` (secondes ou date) ; absent ou illisible : une minute. */
function requestedWait(retryAfter: string | undefined, now: number): number {
  const value = retryAfter?.trim() ?? '';
  if (/^\d+$/.test(value)) return Number(value) * 1_000;
  const date = Date.parse(value);
  return Number.isNaN(date) ? DEFAULT_WAIT_MS : Math.max(0, date - now);
}

/** Refus temporaire ? 429, ou 503 avec `Retry-After` (spec 2.10, §3.1). */
export function temporaryRefusal(
  status: number,
  retryAfter: string | undefined,
  now: number,
): TemporaryRefusal | null {
  if (status !== 429 && !(status === 503 && retryAfter !== undefined)) return null;
  const waitMs = requestedWait(retryAfter, now);
  return { waitMs: waitMs > MAX_WAIT_MS ? null : waitMs };
}

interface SiteState {
  /** Le site a déjà refusé une visite : chargements espacés. */
  limited: boolean;
  /** Il refusait encore après les attentes : un seul essai, jusqu'à la prochaine visite acceptée. */
  closed: boolean;
  lastVisitAt: number;
}

export function createVisitLimiter(options: VisitLimiterOptions = {}): VisitLimiter {
  const now = options.now ?? Date.now;
  // `ref: false` : une attente en cours ne retient pas le processus d'un audit arrêté.
  const sleep = options.sleep ?? ((ms) => delay(ms, undefined, { ref: false }));
  const sites = new Map<string, SiteState>();

  function siteOf(url: string): SiteState {
    const { host } = new URL(url);
    const known = sites.get(host);
    if (known !== undefined) return known;
    const site = { limited: false, closed: false, lastVisitAt: 0 };
    sites.set(host, site);
    return site;
  }

  return {
    async run(url, visit) {
      const site = siteOf(url);
      const spacing = site.lastVisitAt + SPACING_MS - now();
      if (site.limited && spacing > 0) await sleep(spacing);
      for (let waits = 0; ; waits++) {
        site.lastVisitAt = now();
        const { result, refusal } = await visit(); // NOSONAR : une visite après l'autre
        if (refusal === null) {
          site.closed = false;
          return result;
        }
        site.limited = true;
        if (waits === MAX_WAITS) site.closed = true;
        if (site.closed || refusal.waitMs === null) return result;
        await sleep(refusal.waitMs); // NOSONAR : attente voulue avant le nouvel essai
      }
    },
  };
}
