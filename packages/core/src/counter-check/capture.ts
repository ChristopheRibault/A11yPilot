import type { ElementHandle, Page } from 'playwright-core';

// Captures des dossiers (spec 7.1, §4.2) : zone utile seulement, élément entouré.

/** Marge autour de la zone capturée, en pixels. */
const MARGIN = 32;
const MARK_ID = '__a11y-dossier-mark';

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

/** Trait magenta autour d'un rectangle, au-dessus de tout (couche supérieure), sans gêner la page. */
const addMark = ({ id, box }: { id: string; box: Zone }): void => {
  const mark = document.createElement('div');
  mark.id = id;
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
  for (const [name, value] of Object.entries(style))
    mark.style.setProperty(name, value, 'important');
  document.documentElement.append(mark);
  mark.showPopover();
};

export async function captureZone(page: Page, zone?: Zone): Promise<Uint8Array> {
  const clip = zone === undefined ? {} : { clip: zone };
  return new Uint8Array(await page.screenshot({ ...clip, animations: 'disabled' }));
}

/** Capture de `around` (défaut : l'élément), l'élément entouré ; `null` : rien à voir. */
export async function captureMarked(
  page: Page,
  element: ElementHandle,
  around: ElementHandle = element,
): Promise<Uint8Array | null> {
  await bringIntoView(element);
  const zone = await zoneOf(page, around);
  const box = await element.boundingBox();
  if (zone === null || box === null) return null;
  await page.evaluate(addMark, { id: MARK_ID, box });
  try {
    return await captureZone(page, zone);
  } finally {
    await page.evaluate((id) => document.getElementById(id)?.remove(), MARK_ID);
  }
}
