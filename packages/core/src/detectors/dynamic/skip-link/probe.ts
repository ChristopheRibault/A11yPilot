import type { Page } from 'playwright-core';
import {
  focusStep,
  installFocusToolIn,
  truncated,
  type FocusTarget,
  type FocusTool,
} from '../focus-tool.ts';

/** Appuis sur Tab pour trouver le lien d'évitement parmi les premiers éléments atteints. */
export const SKIP_LINK_WINDOW = 5;

/** Relation entre la cible du lien et la zone de contenu principal (`main`, `[role=main]`). */
export type TargetVsMain = 'is' | 'contains' | 'inside' | 'unrelated' | 'no-main';

/** Lien vers un fragment de la même page, relevé quand il a le focus. */
export interface SkipLinkCandidate {
  link: FocusTarget;
  /** Fragment décodé, sans « # ». */
  fragment: string;
  visibleOnFocus: boolean;
  /** `null` : aucune cible dans la page. */
  target: FocusTarget | null;
  /** `null` si pas de cible. */
  targetVsMain: TargetVsMain | null;
}

export interface SkipLinkProbe {
  /** Éléments atteints, dans l'ordre, sans doublon (au plus `SKIP_LINK_WINDOW`). */
  reached: FocusTarget[];
  candidates: SkipLinkCandidate[];
  /** Indice du lien examiné dans `candidates`. */
  chosen: number | null;
  /**
   * Après Entrée sur le lien puis Tab ; `null` si pas de cible. `body` (plus rien de focalisable après
   * la cible) compte comme « après ».
   */
  activation:
    | { next: FocusTarget; position: 'inside' | 'after' | 'before' }
    | { next: 'body'; position: 'after' }
    | null;
  /** `null` : un lien a été trouvé, ou aucun bouton d'accès rapide. */
  button: SkipButtonProbe | null;
}

/** Bouton d'accès rapide, examiné quand la page n'a pas de lien d'évitement (spec 2.11, §3). */
export interface SkipButtonProbe {
  button: FocusTarget;
  visibleOnFocus: boolean;
  /** `not-checked` : pas de zone principale où situer l'effet. */
  outcome: 'works' | 'not-functional' | 'not-checked';
}

/** Verbe d'accès, puis le contenu. */
const SKIP_TO_CONTENT = /\b(?:aller|passer|acc[ée]der|sauter|skip|jump|go)\b.*\bconten[ut]/i;
/** « main » après un verbe anglais seulement (« Passer la main »). */
const SKIP_TO_MAIN = /\b(?:skip|jump|go)\b.*\bmain\b/i;

/** Nom d'un bouton d'accès au contenu, sans ambiguïté : un autre bouton ne doit jamais être activé. */
export function isSkipButtonName(name: string): boolean {
  const text = name.normalize('NFC');
  return SKIP_TO_CONTENT.test(text) || SKIP_TO_MAIN.test(text);
}

/** Nom d'un lien qui évoque le contenu principal. */
const CONTENT_NAME = /contenu|content|principal|main/i;

/** Lien examiné : le premier dont le nom évoque le contenu, sinon le premier. Pure. */
export function chooseSkipLink(candidates: readonly SkipLinkCandidate[]): number | null {
  if (candidates.length === 0) return null;
  const byName = candidates.findIndex((c) => CONTENT_NAME.test(c.link.name));
  return byName === -1 ? 0 : byName;
}

/** Relevé d'un lien dans la page, sans le lien lui-même (déjà décrit par le parcours). */
type LinkInspection = Omit<SkipLinkCandidate, 'link' | 'visibleOnFocus'>;

/** Exécuté dans la page, quand l'élément `uid` a le focus : est-il affiché dans la fenêtre ? */
function isDisplayed(uid: number): boolean {
  const tool = (window as unknown as { __a11yFocus: FocusTool }).__a11yFocus;
  const el = tool.elementOf(uid);
  if (el === undefined) return false;
  const rect = el.getBoundingClientRect();
  return (
    el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
    rect.width >= 2 &&
    rect.height >= 2 &&
    rect.right > 0 &&
    rect.bottom > 0 &&
    rect.left < window.innerWidth &&
    rect.top < window.innerHeight
  );
}

/** Exécuté dans la page : `button` ou `role="button"` ? */
function isButton(uid: number): boolean {
  const tool = (window as unknown as { __a11yFocus: FocusTool }).__a11yFocus;
  const el = tool.elementOf(uid);
  return el?.localName === 'button' || el?.getAttribute('role') === 'button';
}

/** Exécuté dans la page : identifiant de la zone principale, ou `null`. */
function mainUid(): number | null {
  const tool = (window as unknown as { __a11yFocus: FocusTool }).__a11yFocus;
  const main = document.querySelector('main, [role="main"]');
  return main === null ? null : tool.uidOf(main);
}

/**
 * Exécuté dans la page, quand le lien `uid` a le focus : lien vers un fragment de la même page ?
 * Si oui : cible, relation à la zone principale. Autonome (outil `__a11yFocus` requis).
 */
function inspectLink(uid: number): LinkInspection | null {
  const tool = (window as unknown as { __a11yFocus: FocusTool }).__a11yFocus;
  const link = tool.elementOf(uid);
  if (!(link instanceof HTMLAnchorElement) || !link.hasAttribute('href')) return null;
  const url = new URL(link.href);
  const here = new URL(location.href);
  const hash = url.hash;
  url.hash = '';
  here.hash = '';
  // `href="#"` seul donne un fragment vide.
  if (hash === '' || url.href !== here.href) return null;

  let fragment = hash.slice(1);
  try {
    fragment = decodeURIComponent(fragment);
  } catch {
    // Fragment mal encodé : gardé tel quel.
  }
  const target =
    document.getElementById(fragment) ??
    Array.from(document.getElementsByName(fragment)).find((el) => el.localName === 'a') ??
    null;
  if (target === null) return { fragment, target: null, targetVsMain: null };

  const main = document.querySelector('main, [role="main"]');
  let targetVsMain: TargetVsMain;
  if (main === null) targetVsMain = 'no-main';
  else if (target === main) targetVsMain = 'is';
  else if (target.contains(main)) targetVsMain = 'contains';
  else if (main.contains(target)) targetVsMain = 'inside';
  else targetVsMain = 'unrelated';
  return { fragment, target: tool.describe(target), targetVsMain };
}

/** Exécuté dans la page : position de l'élément `nextUid` par rapport à la cible `targetUid`. */
function positionAfterTarget([targetUid, nextUid]: [number, number]):
  'inside' | 'after' | 'before' {
  const tool = (window as unknown as { __a11yFocus: FocusTool }).__a11yFocus;
  const target = tool.elementOf(targetUid);
  const next = tool.elementOf(nextUid);
  if (target === undefined || next === undefined) return 'before';
  if (target.contains(next)) return 'inside';
  return target.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING
    ? 'after'
    : 'before';
}

/** Rend le focus à l'élément, l'active avec Entrée, appuie sur Tab ; rend l'élément atteint. */
async function activateThenTab(page: Page, uid: number): Promise<FocusTarget | 'body'> {
  await page.evaluate(
    (target) =>
      (
        (window as unknown as { __a11yFocus: FocusTool }).__a11yFocus.elementOf(target) as
          HTMLElement | undefined
      )?.focus(),
    uid,
  );
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  return (await focusStep(page)).active;
}

/** Position de l'élément atteint par rapport à `target` ; `body` (plus rien après) : après. */
const positionOf = (page: Page, target: number, next: FocusTarget | 'body') =>
  next === 'body'
    ? Promise.resolve('after' as const)
    : page.evaluate(positionAfterTarget, [target, next.uid] as [number, number]);

/** Effet d'un bouton d'accès rapide ; sans zone principale, il n'est pas activé. */
async function buttonOutcome(page: Page, uid: number): Promise<SkipButtonProbe['outcome']> {
  const main = await page.evaluate(mainUid);
  if (main === null) return 'not-checked';
  const next = await activateThenTab(page, uid);
  return (await positionOf(page, main, next)) === 'before' ? 'not-functional' : 'works';
}

/** Cherche et éprouve le lien d'évitement, à défaut le bouton, au clavier. Page propre requise. */
export async function probeSkipLink(page: Page): Promise<SkipLinkProbe> {
  await installFocusToolIn(page);
  const reached: FocusTarget[] = [];
  const candidates: SkipLinkCandidate[] = [];
  let found: Omit<SkipButtonProbe, 'outcome'> | undefined;
  // Séquentiel par nature (S9382 sans objet) : chaque appui dépend de l'état laissé par le précédent.
  for (let press = 0; press < SKIP_LINK_WINDOW; press++) {
    await page.keyboard.press('Tab'); // NOSONAR
    const { active } = await focusStep(page); // NOSONAR
    if (active === 'body' || reached.some((t) => t.uid === active.uid)) continue;
    reached.push(active);
    // Relevé pendant que l'élément a le focus reçu par Tab : conditions réelles de :focus.
    const visibleOnFocus = await page.evaluate(isDisplayed, active.uid); // NOSONAR
    const inspection = await page.evaluate(inspectLink, active.uid); // NOSONAR
    if (inspection !== null) {
      const target = inspection.target === null ? null : truncated(inspection.target);
      candidates.push({ link: active, ...inspection, visibleOnFocus, target });
    } else if (
      found === undefined &&
      isSkipButtonName(active.name) &&
      (await page.evaluate(isButton, active.uid)) // NOSONAR
    ) {
      found = { button: active, visibleOnFocus };
    }
  }

  const chosen = chooseSkipLink(candidates);
  const base = { reached, candidates, chosen };
  if (chosen === null) {
    const button =
      found === undefined
        ? null
        : { ...found, outcome: await buttonOutcome(page, found.button.uid) };
    return { ...base, activation: null, button };
  }

  const link = candidates[chosen];
  if (link?.target == null) return { ...base, activation: null, button: null };
  const next = await activateThenTab(page, link.link.uid);
  if (next === 'body') return { ...base, activation: { next, position: 'after' }, button: null };
  const position = await positionOf(page, link.target.uid, next);
  return { ...base, activation: { next, position }, button: null };
}
