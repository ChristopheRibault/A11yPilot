import type { ElementHandle, Page } from 'playwright-core';

// Captures des dossiers (spec 7.1, §4.2) : zone utile seulement, élément entouré.

/** Marge autour de la zone capturée, en pixels. */
const MARGIN = 32;
const MARK_ATTRIBUTE = 'data-a11y-dossier-mark';

export interface Zone {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Amène l'élément dans la fenêtre, sans faire défiler la page horizontalement (contenu coupé, 10.11). */
async function bringIntoView(handle: ElementHandle): Promise<void> {
  await handle.evaluate((node) => {
    const el = node as Element;
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    for (const root of [el.ownerDocument.documentElement, el.ownerDocument.body])
      root.scrollLeft = 0;
  });
}

/** Partie de l'élément dans la fenêtre, avec sa marge ; `null` : rien à voir. */
export async function zoneOf(page: Page, handle: ElementHandle): Promise<Zone | null> {
  const box = await handle.boundingBox();
  const viewport = page.viewportSize();
  if (box === null || viewport === null || box.width < 1 || box.height < 1) return null;
  const left = Math.max(0, Math.floor(box.x - MARGIN));
  const top = Math.max(0, Math.floor(box.y - MARGIN));
  const right = Math.min(viewport.width, Math.ceil(box.x + box.width + MARGIN));
  const bottom = Math.min(viewport.height, Math.ceil(box.y + box.height + MARGIN));
  return right <= left || bottom <= top
    ? null
    : { x: left, y: top, width: right - left, height: bottom - top };
}

/** Traits magenta autour des rectangles, au-dessus de tout (couche supérieure), sans gêner la page. */
const addMarks = ({ name, boxes }: { name: string; boxes: Zone[] }): void => {
  for (const box of boxes) {
    const mark = document.createElement('div');
    mark.setAttribute(name, '');
    mark.popover = 'manual';
    const style: Record<string, string> = {
      all: 'initial',
      position: 'fixed',
      left: `${Math.round(box.x) - 5}px`,
      top: `${Math.round(box.y) - 5}px`,
      width: `${Math.round(box.width) + 4}px`,
      height: `${Math.round(box.height) + 4}px`,
      margin: '0',
      border: '3px solid rgb(255, 0, 255)',
      'box-sizing': 'content-box',
      'pointer-events': 'none',
      background: 'transparent',
    };
    for (const [property, value] of Object.entries(style))
      mark.style.setProperty(property, value, 'important');
    document.documentElement.append(mark);
    mark.showPopover();
  }
};

/** Rectangles à entourer : un par ligne pour un lien qui passe à la ligne ; vide : rien à voir. */
async function boxesOf(handle: ElementHandle): Promise<Zone[]> {
  const whole = await handle.boundingBox();
  if (whole === null) return [];
  const lines = await handle.evaluate((node) =>
    Array.from((node as Element).getClientRects(), ({ x, y, width, height }) => ({
      x,
      y,
      width,
      height,
    })).filter(({ width, height }) => width >= 1 && height >= 1),
  );
  if (lines.length < 2) return [whole];
  // Dans un cadre, les lignes sont mesurées depuis le cadre et `whole` depuis la page.
  const dx = whole.x - Math.min(...lines.map(({ x }) => x));
  const dy = whole.y - Math.min(...lines.map(({ y }) => y));
  return lines.map((line) => ({ ...line, x: line.x + dx, y: line.y + dy }));
}

export async function captureZone(page: Page, zone?: Zone): Promise<Uint8Array> {
  const clip = zone === undefined ? {} : { clip: zone };
  return new Uint8Array(await page.screenshot({ ...clip, animations: 'disabled' }));
}

/** Capture avec les traits autour de `boxes`, retirés ensuite. */
async function captureWithMarks(page: Page, boxes: Zone[], zone?: Zone): Promise<Uint8Array> {
  await page.evaluate(addMarks, { name: MARK_ATTRIBUTE, boxes });
  try {
    return await captureZone(page, zone);
  } finally {
    await page.evaluate((name) => {
      document.querySelectorAll(`[${name}]`).forEach((mark) => {
        mark.remove();
      });
    }, MARK_ATTRIBUTE);
  }
}

/** Capture de `around` (défaut : l'élément), l'élément entouré ; `null` : rien à voir. */
export async function captureMarked(
  page: Page,
  element: ElementHandle,
  around: ElementHandle = element,
): Promise<Uint8Array | null> {
  await bringIntoView(element);
  const zone = await zoneOf(page, around);
  const boxes = await boxesOf(element);
  return zone === null || boxes.length === 0 ? null : captureWithMarks(page, boxes, zone);
}

/** Haut ou bas de la page, sans défilement progressif. */
export async function scrollToEnd(page: Page, end: 'top' | 'bottom'): Promise<void> {
  await page.evaluate((to) => {
    const top = to === 'top' ? 0 : document.documentElement.scrollHeight;
    window.scrollTo({ top, left: 0, behavior: 'instant' });
  }, end);
}

/**
 * Fenêtre entière, l'élément entouré : sa place dans la page se voit. Haut de la page, sauf si
 * l'élément est plus bas ; `null` : rien à voir.
 */
export async function captureWindow(
  page: Page,
  element: ElementHandle,
): Promise<Uint8Array | null> {
  await scrollToEnd(page, 'top');
  const box = await element.boundingBox();
  const height = page.viewportSize()?.height ?? 0;
  if (box !== null && box.y + box.height > height) await bringIntoView(element);
  const boxes = await boxesOf(element);
  return boxes.length === 0 ? null : captureWithMarks(page, boxes);
}
