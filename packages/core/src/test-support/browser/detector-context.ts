import type { Page } from 'playwright';
import { onTestFinished } from 'vitest';
import type { ArtifactStore } from '../../artifacts/index.ts';
import { collectPage, loadPage, type PageSnapshot } from '../../collect/index.ts';
import type { DetectorContext } from '../../model/index.ts';
import { fixtureUrl, newGuardedContext } from './open-fixture.ts';

/** Entrepôt qui refuse tout : les détecteurs statiques testés ici n'enregistrent pas de fichier. */
const noArtifacts: ArtifactStore = {
  put: (key) =>
    Promise.reject(new Error(`Aucun entrepôt de fichiers dans ce test (clé « ${key} »).`)),
  get: (ref) =>
    Promise.reject(new Error(`Aucun entrepôt de fichiers dans ce test (référence « ${ref} »).`)),
};

export interface CollectedFixture {
  /** Contexte tel que le reçoit un détecteur : URL finale, page vivante, instantané du collecteur. */
  ctx: DetectorContext;
  page: Page;
  snapshot: PageSnapshot;
  /** Requêtes vers une autre origine que le serveur local : bloquées, jamais envoyées. */
  blockedRequests: string[];
}

/**
 * Collecte une fixture comme le fait l'orchestrateur (contexte protégé, sans attente du réseau)
 * et fournit le contexte d'un détecteur. Fermé automatiquement à la fin du test en cours.
 * Avec `prepare` (spec 2.10, §5) : page neuve, préparée avant son chargement, comme un dynamique.
 * Sans `artifacts`, l'entrepôt refuse tout (détecteurs qui n'enregistrent pas de fichier).
 */
export async function useDetectorContext(
  path: string,
  options: { artifacts?: ArtifactStore; prepare?: (page: Page) => Promise<void> } = {},
): Promise<CollectedFixture> {
  const { context, blockedRequests } = await newGuardedContext();
  onTestFinished(() => context.close());
  const collected = await collectPage(context, fixtureUrl(path), { settleMs: 0 });
  if (!collected.ok) throw new Error(`Collecte de ${path} impossible : ${collected.error.message}`);
  const { snapshot } = collected;
  let { page } = collected;
  if (options.prepare !== undefined) {
    page = await context.newPage();
    await options.prepare(page);
    const loaded = await loadPage(page, snapshot.finalUrl, { settleMs: 0 });
    if (!loaded.ok) throw new Error(`Page préparée impossible : ${loaded.error.message}`);
  }
  return {
    ctx: { url: snapshot.finalUrl, page, snapshot, artifacts: options.artifacts ?? noArtifacts },
    page,
    snapshot,
    blockedRequests,
  };
}
