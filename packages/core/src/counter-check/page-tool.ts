import type { ElementHandle, Page } from 'playwright-core';

// Relevés faits dans la page pour les dossiers (spec 7.1, §4).

export interface HeadingEntry {
  rank: number;
  level: number;
  text: string;
}

export interface LandmarkEntry {
  rank: number;
  role: string;
  name: string;
  text: string;
}

/** Élément en clair : ni HTML, ni valeur de champ. */
export interface ElementFacts {
  tag: string;
  text: string;
  label?: string;
}

interface PageTool {
  find(selector: string): Element | null;
  facts(el: Element): ElementFacts;
  isVisible(el: Element): boolean;
  /** Bloc de texte qui entoure un élément en ligne. */
  blockOf(el: Element): Element;
  headings(concerned: (Element | null)[]): { entries: HeadingEntry[]; ranks: (number | null)[] };
  landmarks(concerned: (Element | null)[]): { entries: LandmarkEntry[]; ranks: (number | null)[] };
}

type ToolWindow = { __a11yDossier: PageTool };

/** Exécuté dans la page : autonome, fonctions fléchées seulement. */
function installPageTool(): void {
  /** Texte visible par un lecteur, sans scripts, styles ni contenu des champs. */
  const textOf = (el: Element, max: number): string => {
    const parts: string[] = [];
    const visit = (node: Node): void => {
      if (node.nodeType === Node.TEXT_NODE) parts.push(node.nodeValue ?? '');
      else if (node.nodeType === Node.ELEMENT_NODE) {
        const name = (node as Element).localName;
        if (name === 'img') parts.push(` ${(node as Element).getAttribute('alt') ?? ''} `);
        if (!['script', 'style', 'textarea', 'select', 'noscript', 'template'].includes(name))
          node.childNodes.forEach(visit);
      }
    };
    visit(el);
    const text = parts.join('').replace(/\s+/g, ' ').trim();
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
  };

  /** Éléments du document et des racines fantômes ouvertes, dans l'ordre. */
  const all = (root: Document | ShadowRoot): Element[] =>
    Array.from(root.querySelectorAll('*')).flatMap((el) =>
      el.shadowRoot === null ? [el] : [el, ...all(el.shadowRoot)],
    );

  const isVisible = (el: Element): boolean => el.checkVisibility({ visibilityProperty: true });

  /** Sélecteur de nos détecteurs : « >> » franchit une racine fantôme ou un cadre de même origine. */
  const find = (selector: string): Element | null => {
    let root: Document | ShadowRoot | null = document;
    let el: Element | null = null;
    try {
      for (const part of selector.split(' >> ')) {
        if (root === null) return null;
        el = root.querySelector(part);
        if (el === null) return null;
        root = el.shadowRoot ?? (el as HTMLIFrameElement).contentDocument ?? null;
      }
    } catch {
      return null;
    }
    return el;
  };

  const facts = (el: Element): ElementFacts => {
    const label = el.getAttribute('aria-label')?.trim() ?? '';
    return { tag: el.localName, text: textOf(el, 100), ...(label === '' ? {} : { label }) };
  };

  const blockOf = (el: Element): Element => {
    let block = el.parentElement ?? el;
    while (
      block.parentElement !== null &&
      ['inline', 'contents'].includes(getComputedStyle(block).display)
    )
      block = block.parentElement;
    return block;
  };

  const ranksOf = (found: Element[], concerned: (Element | null)[]): (number | null)[] =>
    concerned.map((el) => {
      const index = el === null ? -1 : found.indexOf(el);
      return index < 0 ? null : index + 1;
    });

  const levelOf = (el: Element): number =>
    /^h[1-6]$/.test(el.localName) && !el.hasAttribute('aria-level')
      ? Number(el.localName.slice(1))
      : Number(el.getAttribute('aria-level') ?? 2);

  const headings: PageTool['headings'] = (concerned) => {
    const found = all(document).filter(
      (el) => el.matches('h1, h2, h3, h4, h5, h6, [role="heading"]') && isVisible(el),
    );
    return {
      entries: found.map((el, i) => ({ rank: i + 1, level: levelOf(el), text: textOf(el, 120) })),
      ranks: ranksOf(found, concerned),
    };
  };

  const nameOf = (el: Element): string => {
    const root = el.getRootNode() as Document | ShadowRoot;
    const labelled = (el.getAttribute('aria-labelledby') ?? '')
      .split(/\s+/)
      .flatMap((id) => {
        const target = id === '' ? null : root.getElementById(id);
        return target === null ? [] : [textOf(target, 120)];
      })
      .join(' ');
    return labelled || (el.getAttribute('aria-label') ?? el.getAttribute('title') ?? '').trim();
  };

  const landmarkRole = (el: Element): string | null => {
    const explicit = el.getAttribute('role');
    if (explicit !== null) {
      const roles = 'banner complementary contentinfo form main navigation region search';
      return roles.split(' ').includes(explicit) ? explicit : null;
    }
    const scoped = el.parentElement?.closest('article, aside, main, nav, section') != null;
    const named = nameOf(el) !== '';
    const roles: Record<string, string | null> = {
      aside: 'complementary',
      footer: scoped ? null : 'contentinfo',
      form: named ? 'form' : null,
      header: scoped ? null : 'banner',
      main: 'main',
      nav: 'navigation',
      search: 'search',
      section: named ? 'region' : null,
    };
    return roles[el.localName] ?? null;
  };

  const landmarks: PageTool['landmarks'] = (concerned) => {
    const found = all(document).filter((el) => landmarkRole(el) !== null && isVisible(el));
    return {
      entries: found.map((el, i) => ({
        rank: i + 1,
        role: landmarkRole(el) ?? '',
        name: nameOf(el),
        text: textOf(el, 80),
      })),
      ranks: ranksOf(found, concerned),
    };
  };

  (window as unknown as ToolWindow).__a11yDossier = {
    find,
    facts,
    isVisible,
    blockOf,
    headings,
    landmarks,
  };
}

/** Élément d'un constat, retrouvé dans la page rechargée. */
export interface LocatedElement {
  handle: ElementHandle;
  facts: ElementFacts;
  visible: boolean;
}

/** Installe l'outil et retrouve les éléments ; `null` : sélecteur sans résultat ou invalide. */
export async function locateAll(
  page: Page,
  selectors: readonly (string | null)[],
): Promise<(LocatedElement | null)[]> {
  await page.evaluate(installPageTool);
  const located: (LocatedElement | null)[] = [];
  for (const selector of selectors) {
    if (selector === null) {
      located.push(null);
      continue;
    }
    const js = await page.evaluateHandle(
      (s) => (window as unknown as ToolWindow).__a11yDossier.find(s),
      selector,
    );
    const handle = js.asElement();
    if (handle === null) {
      located.push(null);
      continue;
    }
    const info = await page.evaluate((el) => {
      const tool = (window as unknown as ToolWindow).__a11yDossier;
      return { facts: tool.facts(el), visible: tool.isVisible(el) };
    }, handle);
    located.push({ handle, ...info });
  }
  return located;
}

/** Plan des titres ou régions, et rang des éléments concernés. */
export function outlineOf(
  page: Page,
  kind: 'headings' | 'landmarks',
  located: readonly (LocatedElement | null)[],
): Promise<{ entries: (HeadingEntry | LandmarkEntry)[]; ranks: (number | null)[] }> {
  return page.evaluate(
    ([name, handles]) =>
      (window as unknown as ToolWindow).__a11yDossier[name](handles as (Element | null)[]),
    [kind, located.map((element) => element?.handle ?? null)] as const,
  );
}

/** Bloc de texte autour d'un élément. */
export async function blockAround(page: Page, handle: ElementHandle): Promise<ElementHandle> {
  const block = await page.evaluateHandle(
    (el) => (window as unknown as ToolWindow).__a11yDossier.blockOf(el as Element),
    handle,
  );
  return block.asElement() ?? handle;
}
