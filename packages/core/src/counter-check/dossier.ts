import type { Page } from 'playwright-core';
import {
  focusStep,
  installFocusToolIn,
  type FocusTarget,
} from '../detectors/dynamic/focus-tool.ts';
import { afterTwoFrames } from '../detectors/dynamic/frames.ts';
import { walkKeyboard, type WalkEnd } from '../detectors/dynamic/keyboard/index.ts';
import { probeOrientation } from '../detectors/dynamic/orientation/index.ts';
import { REFLOW_VIEWPORT } from '../detectors/dynamic/reflow/index.ts';
import { applyTextSpacing, applyTextZoom } from '../detectors/dynamic/text-fit/index.ts';
import type { Finding } from '../model/index.ts';
import { comparedPageOf } from '../detectors/sample/site-consistency/compared-page.ts';
import { captureMarked, captureWindow, captureZone, scrollToEnd, zoneOf } from './capture.ts';
import { comparedElement, excerptsOf } from './compared-element.ts';
import { blockAround, locateAll, outlineOf, type LocatedElement } from './page-tool.ts';
import type { DossierKind } from './rules.ts';

// Dossier d'une règle (spec 7.1, §4) : ce que l'IA verra. Le code agit, l'IA regarde.

export interface DossierImage {
  /** `img-1`, `img-2`… */
  id: string;
  /** Ce que montre l'image. */
  label: string;
  data: Uint8Array;
}

export interface DossierItem {
  /** `c-1`, `c-2`… dans l'ordre des constats reçus. */
  id: string;
  /** Élément cité introuvable ou invisible dans la page rechargée : pas de jugement possible. */
  missing: boolean;
  /** Faits propres au constat (élément, mesures), sans HTML ni valeur de champ. */
  detail: Record<string, unknown>;
  /** Images de ce constat. */
  images: string[];
}

export interface Dossier {
  /** Faits communs à tous les constats (plan des titres, parcours…). */
  shared: Record<string, unknown>;
  /** Images communes à tous les constats. */
  sharedImages: string[];
  items: DossierItem[];
  images: DossierImage[];
}

/** Ouvre la page à laquelle un constat compare la sienne (`page-1`) ; l'appelant la ferme. */
export type OpenComparedPage = (pageId: string) => Promise<Page>;

/** Appuis sur Tab montrés pour les liens d'évitement : autant que le détecteur en examine. */
const FIRST_TABS = 5;
/** Éléments cités au plus dans un parcours. */
const MAX_REACHED = 100;

/** Dossier en cours de constitution. */
interface Draft {
  page: Page;
  dossier: Dossier;
  /** Constats, avec leur élément ; `target` nul : élément introuvable, ou constat sur la page entière. */
  entries: {
    finding: Finding;
    item: DossierItem;
    target: LocatedElement | null;
    wholePage: boolean;
  }[];
  addImage: (label: string, data: Uint8Array, owner: string[]) => void;
  /** Absent : la page est jugée seule. */
  openCompared: OpenComparedPage | undefined;
}

type Builder = (draft: Draft) => Promise<void>;

const selectorOf = ({ evidence }: Finding): string | null => {
  const element = evidence.find((item) => item.kind === 'element');
  return element?.selector ?? null;
};

/** « a « Accueil » » ; un champ est cité sans nom : ce peut être sa valeur. */
function nameOf(target: FocusTarget): string {
  const isField = ['input', 'textarea', 'select'].includes(target.tag);
  return isField || target.name === '' ? target.tag : `${target.tag} « ${target.name} »`;
}

/** Chaque élément visible, entouré ; un constat sur la page entière montre la fenêtre. */
async function captureItems(draft: Draft, label: string): Promise<void> {
  const { page, entries, addImage } = draft;
  for (const { item, target, wholePage } of entries) {
    if (wholePage) addImage(`${item.id}, fenêtre ${label}`, await captureZone(page), item.images);
    if (target === null || !target.visible) continue;
    const data = await captureMarked(page, target.handle);
    if (data !== null) addImage(`${item.id}, élément ${label}`, data, item.images);
  }
}

/** Un constat dont rien n'a pu être montré ne peut pas être jugé. */
function requireImages({ entries }: Draft): void {
  for (const { item } of entries) if (item.images.length === 0) item.missing = true;
}

const outline =
  (kind: 'headings' | 'landmarks'): Builder =>
  async ({ page, dossier, entries }) => {
    const targets = entries.map(({ target }) => target);
    const { entries: found, ranks } = await outlineOf(page, kind, targets);
    dossier.shared[kind] = found;
    for (const [index, { item }] of entries.entries()) {
      const rank = ranks[index] ?? null;
      if (rank === null) item.missing = true;
      else item.detail['rank'] = rank;
    }
  };

const surroundings: Builder = async (draft) => {
  for (const { item, target } of draft.entries) {
    if (target === null || !target.visible) continue;
    const block = await blockAround(draft.page, target.handle);
    const data = await captureMarked(draft.page, target.handle, block);
    if (data !== null) draft.addImage(`${item.id}, lien et son texte`, data, item.images);
  }
  requireImages(draft);
};

const beforeAfter =
  (transform: (page: Page) => Promise<void>, name: string): Builder =>
  async (draft) => {
    await captureItems(draft, `avant ${name}`);
    await transform(draft.page);
    await captureItems(draft, `après ${name}`);
    // Une image sur deux ne permet pas de comparer.
    for (const { item } of draft.entries) if (item.images.length < 2) item.missing = true;
  };

const focus: Builder = async ({ page, entries, addImage }) => {
  // Un vrai appui sur Tab : le navigateur affiche ensuite le focus comme au clavier (`:focus-visible`).
  await page.keyboard.press('Tab');
  for (const { item, target } of entries) {
    if (target === null) continue;
    await target.handle.evaluate((el) => {
      (el as HTMLElement).focus();
    });
    await afterTwoFrames(page);
    const zone = await zoneOf(page, target.handle);
    const withFocus = zone === null ? null : await captureZone(page, zone);
    const viewport = await captureZone(page);
    await target.handle.evaluate((el) => {
      (el as HTMLElement).blur();
    });
    if (zone !== null && withFocus !== null) {
      const without = await captureZone(page, zone);
      addImage(`${item.id}, élément sans le focus`, without, item.images);
      addImage(`${item.id}, élément avec le focus`, withFocus, item.images);
    }
    addImage(`${item.id}, fenêtre entière, élément avec le focus`, viewport, item.images);
  }
};

/** Fin du parcours en clair. */
function endLabel(end: WalkEnd): string {
  switch (end.kind) {
    case 'cycle':
      return 'tour complet';
    case 'loop':
      return 'boucle';
    case 'stuck':
      if (end.shiftTabExits) return 'focus bloqué avec Tab, sortie possible avec Maj+Tab';
      return end.escapeExits === true
        ? 'focus bloqué avec Tab, sortie possible avec Échap'
        : 'focus bloqué, aucune sortie trouvée';
    case 'frame':
      return 'focus resté dans un cadre';
    case 'limit':
      return "parcours arrêté à la limite d'appuis";
    case 'empty':
      return "Tab n'atteint aucun élément";
  }
}

const keyboardWalk: Builder = async (draft) => {
  const { page, dossier, entries, addImage } = draft;
  const walk = await walkKeyboard(page, {
    onTrap: async () => {
      const label = 'fenêtre au moment où le parcours se bloque ou tourne en rond';
      addImage(label, await captureZone(page), dossier.sharedImages);
    },
  });
  const actives = walk.presses.flatMap(({ active }) => (active === 'body' ? [] : [active]));
  // Le dernier appui d'un tour complet revient au premier élément, déjà cité.
  const reached = walk.end.kind === 'cycle' ? actives.slice(0, -1) : actives;
  dossier.shared['end'] = endLabel(walk.end);
  dossier.shared['reached'] = reached.slice(0, MAX_REACHED).map(nameOf);
  dossier.shared['expectedCount'] = walk.expected.length;
  for (const { item, target } of entries) {
    if (target === null) continue;
    const uid = await target.handle.evaluate((el) =>
      (window as unknown as { __a11yFocus: { uidOf(el: Element): number } }).__a11yFocus.uidOf(
        el as Element,
      ),
    );
    const index = reached.findIndex((active) => active.uid === uid);
    item.detail['reachedAt'] = index < 0 ? null : index + 1;
  }
  await captureItems(draft, 'dans la page');
};

const firstTabs: Builder = async ({ page, dossier, addImage }) => {
  await installFocusToolIn(page);
  const reached: string[] = [];
  for (let press = 1; press <= FIRST_TABS; press++) {
    await page.keyboard.press('Tab');
    const { active } = await focusStep(page);
    reached.push(active === 'body' ? 'fin de la page' : nameOf(active));
    const label = `fenêtre après l'appui n° ${press} sur Tab`;
    addImage(label, await captureZone(page), dossier.sharedImages);
  }
  dossier.shared['reached'] = reached;
};

const reflow: Builder = async (draft) => {
  await draft.page.setViewportSize(REFLOW_VIEWPORT);
  await afterTwoFrames(draft.page);
  await captureItems(draft, 'sur 320 px de large');
  requireImages(draft);
};

const orientation: Builder = async ({ page, dossier, addImage }) => {
  const { screenshots } = await probeOrientation(page);
  addImage('page en paysage', screenshots.landscape, dossier.sharedImages);
  addImage('page en portrait', screenshots.portrait, dossier.sharedImages);
};

/** Étiquettes comparées : le message envoyé ne les cite pas (§14). */
function citeLabels(item: DossierItem, finding: Finding): void {
  const labels = excerptsOf(finding, 'étiquette');
  if (labels.length > 0) item.detail['labels'] = labels;
}

const fields: Builder = async (draft) => {
  for (const { finding, item } of draft.entries) {
    citeLabels(item, finding);
    const selectors = finding.evidence.flatMap((e) => (e.kind === 'element' ? [e.selector] : []));
    for (const [index, field] of (await locateAll(draft.page, selectors)).entries()) {
      if (field?.visible !== true) continue;
      // Le bloc du champ : son étiquette se lit à côté.
      const block = await blockAround(draft.page, field.handle);
      const data = await captureMarked(draft.page, field.handle, block);
      if (data !== null) draft.addImage(`${item.id}, champ n° ${index + 1}`, data, item.images);
    }
  }
  requireImages(draft);
};

const pageEnds: Builder = async ({ page, dossier, addImage }) => {
  await scrollToEnd(page, 'top');
  addImage('haut de la page', await captureZone(page), dossier.sharedImages);
  await scrollToEnd(page, 'bottom');
  addImage('bas de la page', await captureZone(page), dossier.sharedImages);
};

const twoPages: Builder = async ({ page, entries, addImage, openCompared }) => {
  const opened = new Map<string, Page>();
  for (const { finding, item, target, wholePage } of entries) {
    if (target === null && !wholePage) continue;
    const pageId = comparedPageOf(finding);
    if (pageId === null || openCompared === undefined)
      throw new Error('Page de comparaison inconnue.');
    const other = opened.get(pageId) ?? (await openCompared(pageId));
    opened.set(pageId, other);
    citeLabels(item, finding);

    if (target === null) await scrollToEnd(page, 'top');
    const here =
      target === null ? await captureZone(page) : await captureWindow(page, target.handle);
    if (here === null || target?.visible === false) {
      item.missing = true;
      continue;
    }
    const compared = await comparedElement(page, other, finding, target && selectorOf(finding));
    const marked = compared === null ? null : await captureWindow(other, compared);
    if (marked === null) await scrollToEnd(other, 'top');
    const what = target === null ? 'cette page' : 'cette page, élément entouré';
    const there = marked === null ? 'élément non retrouvé' : 'élément entouré';
    addImage(`${item.id}, ${what}`, here, item.images);
    addImage(
      `${item.id}, page comparée (${pageId}), ${there}`,
      marked ?? (await captureZone(other)),
      item.images,
    );
  }
};

const BUILDERS: Readonly<Record<DossierKind, Builder>> = {
  headings: outline('headings'),
  landmarks: outline('landmarks'),
  surroundings,
  'text-spacing': beforeAfter(applyTextSpacing, "l'agrandissement des espacements"),
  'text-zoom': beforeAfter(applyTextZoom, "l'agrandissement du texte à 200 %"),
  focus,
  'keyboard-walk': keyboardWalk,
  'first-tabs': firstTabs,
  reflow,
  orientation,
  fields,
  'page-ends': pageEnds,
  'two-pages': twoPages,
};

/** Constitue le dossier des constats d'une règle sur une page neuve, déjà chargée. */
export async function buildDossier(
  page: Page,
  kind: DossierKind,
  findings: readonly Finding[],
  openCompared?: OpenComparedPage,
): Promise<Dossier> {
  const dossier: Dossier = { shared: {}, sharedImages: [], items: [], images: [] };
  const selectors = findings.map(selectorOf);
  const located = await locateAll(page, selectors);
  const entries = findings.map((finding, index) => {
    const target = located[index] ?? null;
    const wholePage = selectors[index] === null;
    const item: DossierItem = {
      id: `c-${index + 1}`,
      missing: target === null && !wholePage,
      detail: { ...target?.facts },
      images: [],
    };
    dossier.items.push(item);
    return { finding, item, target, wholePage };
  });
  // Plus rien à montrer : la page n'est pas transformée pour rien.
  if (dossier.items.every(({ missing }) => missing)) return dossier;
  await BUILDERS[kind]({
    page,
    dossier,
    entries,
    openCompared,
    addImage: (label, data, owner) => {
      const id = `img-${dossier.images.length + 1}`;
      dossier.images.push({ id, label, data });
      owner.push(id);
    },
  });
  return dossier;
}
