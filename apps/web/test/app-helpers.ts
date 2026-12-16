// Outils communs des tests d'intégration de l'application (navigateur partagé du cœur).
import {
  auditPage,
  createAxeDetector,
  createFocusVisibleDetector,
  createHtmlChecksDetector,
  createKeyboardDetector,
  createNuHtmlDetector,
  createOrientationDetector,
  createReflowDetector,
  createSkipLinkDetector,
  createTextSpacingDetector,
  createTextZoomDetector,
  loadRgaaReferential,
  runAxe,
  type Finding,
} from '@allytandem/core';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { newGuardedContext } from '@allytandem/core/testing';
import { expect, onTestFinished } from 'vitest';

// Types de Playwright tirés du harnais du cœur.
export type BrowserContext = Awaited<ReturnType<typeof newGuardedContext>>['context'];
export type Page = Awaited<ReturnType<BrowserContext['newPage']>>;

export const REMINDER =
  'Pré-audit automatique : propositions à valider par un auditeur, pas un audit officiel.';

const referential = loadRgaaReferential('4.1.2');

/** Navigateur : JavaScript (actif par défaut) et apparence du système (claire par défaut). */
export interface OpenOptions {
  javaScript?: boolean;
  colorScheme?: 'light' | 'dark';
}

/** Contexte où seule l'application testée (et le serveur des fixtures) est joignable. */
export async function appContext(
  base: string,
  options: OpenOptions = {},
): Promise<{ context: BrowserContext; blocked: string[] }> {
  const { context, blockedRequests } = await newGuardedContext({
    allowedOrigins: [base],
    javaScriptEnabled: options.javaScript ?? true,
    colorScheme: options.colorScheme ?? 'light',
  });
  onTestFinished(async () => {
    await context.close();
    expect(blockedRequests, 'requêtes hors de 127.0.0.1').toEqual([]);
  });
  return { context, blocked: blockedRequests };
}

export async function open(
  base: string,
  path: string,
  options: OpenOptions = {},
): Promise<{ page: Page; status: number | null }> {
  const { context } = await appContext(base, options);
  const page = await context.newPage();
  const response = await page.goto(new URL(path, base).href, { waitUntil: 'load' });
  return { page, status: response?.status() ?? null };
}

/** Texte des cellules de chaque ligne du corps d'un tableau. */
export function rowsOf(page: Page, caption: string): Promise<string[][]> {
  return page
    .getByRole('table', { name: caption })
    .locator('tbody tr')
    .evaluateAll((rows) =>
      rows.map((row) =>
        [...row.querySelectorAll('th, td')].map((cell) =>
          (cell.textContent ?? '').replace(/\s+/g, ' ').trim(),
        ),
      ),
    );
}

/**
 * Cartes d'une liste de la région `region` (spec UI.4, §5.2) : texte de chaque élément de la liste
 * placée directement dans la région, espaces ramenés à une espace simple.
 */
export function cardsOf(page: Page, region: string): Promise<string[]> {
  return page
    .getByRole('region', { name: region, exact: true })
    .locator(':scope > ul > li')
    .evaluateAll((items) =>
      items.map((item) => (item.textContent ?? '').replace(/\s+/g, ' ').trim()),
    );
}

/** Titres de niveau 3 de la région `region` (titres des cartes), dans l'ordre. */
export function cardHeadingsOf(page: Page, region: string): Promise<string[]> {
  return page
    .getByRole('region', { name: region, exact: true })
    .getByRole('heading', { level: 3 })
    .allTextContents();
}

/** Détecteurs du moteur de l'outil passés sur les écrans de l'application (sans IA). */
const DETECTORS = () => [
  createAxeDetector(),
  createHtmlChecksDetector(),
  createNuHtmlDetector(),
  createKeyboardDetector(),
  createSkipLinkDetector(),
  createFocusVisibleDetector(),
  createReflowDetector(),
  createTextZoomDetector(),
  createTextSpacingDetector(),
  createOrientationDetector(),
];

const describeFinding = (f: Finding) =>
  `${f.criterion} ${f.ruleId} : ${f.message} (${JSON.stringify(f.evidence[0])})`;

/**
 * Passe un écran (requête GET) au moteur de l'outil : aucun détecteur en échec, constats `review`
 * affichés pour le bilan, et rend les constats `certain` (aucun attendu).
 */
export async function certainFindingsOf(
  name: string,
  base: string,
  path: string,
  options: OpenOptions = {},
): Promise<string[]> {
  const { context } = await appContext(base, options);
  const result = await auditPage(context, new URL(path, base).href, {
    detectors: DETECTORS(),
    referential,
  });
  if (!result.ok) throw new Error(`${name} : ${result.error.message}`);
  const failed = result.runs.filter((run) => run.outcome === 'failed');
  expect(failed.map((run) => run.detector)).toEqual([]);
  const findings = result.runs.flatMap((run) =>
    run.outcome === 'succeeded' ? run.result.findings : [],
  );
  const review = findings.filter((f) => f.level !== 'certain').map(describeFinding);
  if (review.length > 0) console.info(`[${name}] constats à examiner :\n${review.join('\n')}`);
  return findings.filter((f) => f.level === 'certain').map(describeFinding);
}

/**
 * Violations axe hors bonnes pratiques et règles expérimentales, sur une page déjà dans l'état voulu
 * (écran que le collecteur ne peut pas recharger : 404, formulaire après envoi…).
 */
export async function axeViolationsOf(page: Page): Promise<string[]> {
  const results = await runAxe(page);
  return results.violations
    .filter((rule) => !rule.tags.some((tag) => tag === 'best-practice' || tag === 'experimental'))
    .map((rule) => `${rule.id} : ${rule.nodes.map((node) => node.target.join(' ')).join(', ')}`);
}

/**
 * Sert un fichier HTML téléchargé à l'adresse `/fichier`, comme le ferait un site ; rend l'origine.
 * Le serveur s'arrête à la fin du test.
 */
export async function serveFile(html: string): Promise<string> {
  const server = createServer((request, response) => {
    const found = request.url === '/fichier';
    response.writeHead(found ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
    response.end(found ? html : '');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/**
 * Impose une police large à toute la page : Verdana (macOS, Windows) ou DejaVu Sans (Linux), de
 * mêmes largeurs. La police du système change d'un poste à l'autre ; la mise en page doit tenir.
 */
export async function useWideFont(page: Page): Promise<void> {
  await page.addStyleTag({
    content: ":root { --font-body: Verdana, 'DejaVu Sans', sans-serif !important; }",
  });
}
