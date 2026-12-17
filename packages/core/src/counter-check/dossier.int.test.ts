import { describe, expect, it } from 'vitest';
import { openFixture, useFixture } from '../test-support/browser/index.ts';
import { reviewFinding } from './counter-check.fixture.ts';
import { buildDossier, type Dossier, type DossierImage } from './dossier.ts';

// Dossiers constitués dans une vraie page (spec 7.1, §4).

const PAGE = 'counter-check/page.html';

/** Taille d'un PNG (en-tête IHDR). */
function sizeOf(image: DossierImage | undefined): { width: number; height: number } {
  if (image === undefined) throw new Error('image attendue');
  const view = new DataView(image.data.buffer, image.data.byteOffset);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** Nombre de pixels du trait qui entoure l'élément (magenta pur). */
async function markedPixels(image: DossierImage | undefined): Promise<number> {
  if (image === undefined) throw new Error('image attendue');
  const fixture = await openFixture(PAGE);
  try {
    return await fixture.page.evaluate(async (base64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${base64}`;
      await img.decode();
      const canvas = new OffscreenCanvas(img.width, img.height);
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('canvas 2d indisponible');
      context.drawImage(img, 0, 0);
      const { data } = context.getImageData(0, 0, img.width, img.height);
      let count = 0;
      for (let i = 0; i < data.length; i += 4)
        if (data[i] === 255 && data[i + 1] === 0 && data[i + 2] === 255) count += 1;
      return count;
    }, Buffer.from(image.data).toString('base64'));
  } finally {
    await fixture.close();
  }
}

const imagesOf = (dossier: Dossier, index = 0) =>
  (dossier.items[index]?.images ?? []).map((id) => dossier.images.find((i) => i.id === id));

/** Ouvre une fixture et constitue le dossier ; note les navigations et envois pendant ce temps. */
async function build(
  fixture: string,
  kind: Parameters<typeof buildDossier>[1],
  findings: Parameters<typeof buildDossier>[2],
) {
  const { page, url } = await useFixture(fixture);
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.isNavigationRequest()) requests.push(`${request.method()} ${request.url()}`);
  });
  const dossier = await buildDossier(page, kind, findings);
  expect(requests).toEqual([]);
  expect(page.url()).toBe(url);
  return { dossier, page };
}

describe('titres et régions : texte seul', () => {
  it('plan des titres visibles, titre concerné repéré', async () => {
    const { dossier } = await build(PAGE, 'headings', [
      reviewFinding('axe/heading-order', '#saut'),
      reviewFinding('axe/empty-heading', '#vide'),
    ]);
    expect(dossier.images).toEqual([]);
    expect(dossier.shared).toEqual({
      headings: [
        { rank: 1, level: 1, text: 'Médiathèque des Tilleuls' },
        { rank: 2, level: 2, text: 'Horaires' },
        { rank: 3, level: 4, text: 'Pendant les vacances' },
        { rank: 4, level: 3, text: '' },
      ],
    });
    expect(dossier.items.map(({ id, missing, detail }) => [id, missing, detail['rank']])).toEqual([
      ['c-1', false, 3],
      ['c-2', false, 4],
    ]);
  });

  it('régions : rôle, nom, début du texte, région concernée repérée', async () => {
    const { dossier } = await build(PAGE, 'landmarks', [
      reviewFinding('axe/landmark-unique', '#region-1'),
    ]);
    expect(dossier.images).toEqual([]);
    const { landmarks } = dossier.shared as { landmarks: Record<string, unknown>[] };
    expect(landmarks.map(({ role, name }) => [role, name])).toEqual([
      ['banner', ''],
      ['navigation', 'Principale'],
      ['main', ''],
      ['region', 'Actualités'],
      ['region', 'Actualités'],
    ]);
    expect(landmarks[3]).toMatchObject({ rank: 4, text: 'Atelier de samedi' });
    expect(dossier.items[0]?.detail).toMatchObject({ rank: 4 });
  });
});

describe('zones capturées', () => {
  it('lien dans un texte : paragraphe entier, lien entouré', async () => {
    const { dossier } = await build(PAGE, 'surroundings', [
      reviewFinding('axe/link-in-text-block', '#lien'),
    ]);
    const [image] = imagesOf(dossier);
    const { width, height } = sizeOf(image);
    // Paragraphe sur toute la largeur du contenu, une ligne de haut avec sa marge.
    expect(width).toBeGreaterThan(1000);
    expect(height).toBeLessThan(250);
    expect(await markedPixels(image)).toBeGreaterThan(50);
    expect(dossier.items[0]?.detail).toMatchObject({ tag: 'a', text: 'le règlement' });
  });

  it('lien sur deux lignes : chaque ligne entourée, pas le paragraphe', async () => {
    const { dossier } = await build('counter-check/corpus/liens.html', 'surroundings', [
      reviewFinding('axe/link-in-text-block', '#tarifs'),
    ]);
    const pixels = await markedPixels(imagesOf(dossier)[0]);
    // Autour du paragraphe (640 px de large) : environ 4 000 pixels.
    expect(pixels).toBeGreaterThan(500);
    expect(pixels).toBeLessThan(2500);
  });

  it.each([
    ['text-spacing', 'text-spacing/text-spacing-clipped', PAGE, '#boite'],
    ['text-zoom', 'text-zoom/text-zoom-clipped', 'text-fit/zoom-clip.html', '#menu'],
  ] as const)('%s : avant et après la transformation', async (kind, key, fixture, selector) => {
    const { dossier } = await build(fixture, kind, [reviewFinding(key, selector)]);
    const [before, after] = imagesOf(dossier);
    expect(before?.label).toMatch(/avant/);
    expect(after?.label).toMatch(/après/);
    expect(Buffer.from(before?.data ?? []).equals(Buffer.from(after?.data ?? []))).toBe(false);
    expect(await markedPixels(before)).toBeGreaterThan(50);
    expect(await markedPixels(after)).toBeGreaterThan(50);
  });

  it('focus : sans, avec, fenêtre entière ; jamais entouré', async () => {
    const { dossier } = await build('focus-visible/healthy.html', 'focus', [
      reviewFinding('focus-visible/focus-not-visible', '#l1'),
    ]);
    const images = imagesOf(dossier);
    expect(images.map((image) => image?.label)).toEqual([
      expect.stringMatching(/sans le focus/),
      expect.stringMatching(/avec le focus/),
      expect.stringMatching(/fenêtre/),
    ]);
    const [without, withFocus, viewport] = images;
    expect(sizeOf(without)).toEqual(sizeOf(withFocus));
    expect(Buffer.from(without?.data ?? []).equals(Buffer.from(withFocus?.data ?? []))).toBe(false);
    expect(sizeOf(viewport)).toEqual({ width: 1280, height: 800 });
    for (const image of images) expect(await markedPixels(image)).toBe(0);
  });

  it('320 px : zone de l’élément, jamais plus large que la fenêtre', async () => {
    const { dossier, page } = await build('reflow/clipped.html', 'reflow', [
      reviewFinding('reflow/reflow-clipped', '#cadre'),
    ]);
    expect(page.viewportSize()).toEqual({ width: 320, height: 256 });
    expect(sizeOf(imagesOf(dossier)[0]).width).toBeLessThanOrEqual(320);
  });

  it('constat sans élément (page entière) : fenêtre, pas « introuvable »', async () => {
    const { dossier } = await build('reflow/clipped.html', 'reflow', [
      reviewFinding('reflow/reflow-clipped', null),
    ]);
    expect(dossier.items[0]?.missing).toBe(false);
    expect(sizeOf(imagesOf(dossier)[0])).toEqual({ width: 320, height: 256 });
  });

  it('orientation : paysage et portrait, communs à tous les constats', async () => {
    const { dossier } = await build('orientation/lock-message.html', 'orientation', [
      reviewFinding('orientation/orientation-content-hidden', null),
    ]);
    const shared = dossier.sharedImages.map((id) => dossier.images.find((i) => i.id === id));
    expect(shared.map((image) => image?.label)).toEqual([
      expect.stringMatching(/paysage/),
      expect.stringMatching(/portrait/),
    ]);
    expect(shared.map(sizeOf)).toEqual([
      { width: 844, height: 390 },
      { width: 390, height: 844 },
    ]);
  });
});

describe('clavier', () => {
  it('parcours : éléments atteints dans l’ordre, fin du tour', async () => {
    // Ancienne erreur du Jalon D : boucle signalée alors que le tour est complet (spec 2.11, §2).
    const { dossier } = await build('keyboard/start-outside.html', 'keyboard-walk', [
      reviewFinding('keyboard/focus-loop', '#a1', { criterion: '12.9' }),
    ]);
    expect(dossier.shared).toMatchObject({
      end: 'tour complet',
      reached: ['a « Un »', 'a « Deux »', 'a « Trois »'],
      expectedCount: 3,
    });
  });

  it('vraie boucle : dite, avec la fenêtre au moment du défaut', async () => {
    const { dossier } = await build('keyboard/loop.html', 'keyboard-walk', [
      reviewFinding('keyboard/focus-loop', '#accepter', { criterion: '12.9' }),
    ]);
    expect(dossier.shared['end']).toBe('boucle');
    expect(dossier.sharedImages).toHaveLength(1);
    expect(sizeOf(dossier.images[0])).toEqual({ width: 1280, height: 800 });
  });

  it('premiers appuis sur Tab : une image par appui, élément atteint nommé', async () => {
    // Ancienne erreur du Jalon D : « aucun lien d'évitement » alors qu'un bouton fonctionne.
    const { dossier } = await build('skip-link/button.html', 'first-tabs', [
      reviewFinding('skip-link/skip-link-missing', '#acces', { criterion: '12.7' }),
    ]);
    expect(dossier.shared['reached']).toEqual([
      'button « Passer au contenu principal »',
      'a « Un »',
      'a « Deux »',
      'a « Article »',
      'fin de la page',
    ]);
    expect(dossier.sharedImages).toHaveLength(5);
  });
});

describe('élément absent et données protégées', () => {
  it.each([
    ['disparu', '#inexistant'],
    ['masqué', '#masque'],
    ['sélecteur invalide', '>>> ['],
  ])('%s : signalé introuvable, aucune image', async (_case, selector) => {
    const { dossier } = await build(PAGE, 'surroundings', [
      reviewFinding('axe/link-in-text-block', selector),
      reviewFinding('axe/link-in-text-block', '#lien'),
    ]);
    expect(dossier.items.map(({ missing }) => missing)).toEqual([true, false]);
    expect(dossier.items[0]?.images).toEqual([]);
    expect(dossier.images).toHaveLength(1);
  });

  it('élément sans être visible à la prise de focus : gardé, c’est le constat', async () => {
    const { dossier } = await build('focus-visible/hidden.html', 'focus', [
      reviewFinding('focus-visible/focus-on-hidden-element', '#hors-ecran'),
    ]);
    expect(dossier.items[0]?.missing).toBe(false);
    expect(imagesOf(dossier).at(-1)?.label).toMatch(/fenêtre/);
  });

  it('racine fantôme : élément retrouvé', async () => {
    const { dossier } = await build('focus-visible/shadow.html', 'focus', [
      reviewFinding('focus-visible/focus-not-visible', '#hote >> #interne'),
    ]);
    expect(dossier.items[0]).toMatchObject({
      missing: false,
      detail: { tag: 'button', text: 'Interne' },
    });
  });

  it('valeur d’un champ jamais relevée', async () => {
    const { dossier } = await build(PAGE, 'focus', [
      reviewFinding('focus-visible/focus-not-visible', '#nom'),
    ]);
    const facts = [dossier.shared, dossier.items, dossier.images.map(({ label }) => label)];
    expect(JSON.stringify(facts)).not.toContain('valeur-privee');
  });
});

describe('pages comparées (spec 7.1, §15.1)', () => {
  const CORPUS = 'counter-check/corpus';
  const NAV = 'body > header:nth-of-type(1) > nav:nth-of-type(1)';
  const moved = (selector: string | null, key = 'navigation-moved', message = '') =>
    reviewFinding(`site-consistency/${key}`, selector, {
      criterion: '12.2',
      message: message || 'Le bloc n’est pas à la même place que sur page-1.',
    });

  /** Dossier de la page `fixture`, comparée à l'accueil ; note les pages demandées. */
  async function compare(fixture: string, findings: Parameters<typeof buildDossier>[2]) {
    const { page } = await useFixture(`${CORPUS}/${fixture}`);
    const asked: string[] = [];
    const dossier = await buildDossier(page, 'two-pages', findings, async (pageId) => {
      asked.push(pageId);
      return (await useFixture(`${CORPUS}/site-accueil.html`)).page;
    });
    return { dossier, asked };
  }

  it('fenêtre entière des deux pages, l’élément entouré sur chacune', async () => {
    const { dossier, asked } = await compare('site-famille.html', [moved(NAV)]);
    const [here, there] = imagesOf(dossier);
    expect(asked).toEqual(['page-1']);
    expect(here?.label).toMatch(/cette page/);
    expect(there?.label).toMatch(/page comparée/);
    for (const image of [here, there]) {
      expect(sizeOf(image)).toEqual({ width: 1280, height: 800 });
      expect(await markedPixels(image)).toBeGreaterThan(500);
    }
  });

  it('élément absent de la page : fenêtre seule, élément entouré sur l’autre', async () => {
    const missing = reviewFinding('site-consistency/navigation-missing', null, {
      message: 'Le bloc « Menu principal », présent sur page-1, est absent de cette page.',
      evidence: [{ kind: 'excerpt', label: 'menu absent', value: 'Menu principal' }],
    });
    const { dossier } = await compare('site-jeunesse.html', [missing]);
    const [here, there] = imagesOf(dossier);
    expect(await markedPixels(here)).toBe(0);
    expect(await markedPixels(there)).toBeGreaterThan(500);
  });

  it.each([
    ['search-access-missing', 'moteur de recherche'],
    ['sitemap-access-missing', 'plan du site'],
  ])('%s : accès retrouvé et entouré sur la page comparée', async (key, name) => {
    const message = `Aucun accès au ${name} repéré sur cette page, alors que page-1 en a un.`;
    const { dossier } = await compare('site-jeunesse.html', [moved(null, key, message)]);
    expect(await markedPixels(imagesOf(dossier)[1])).toBeGreaterThan(200);
  });

  it('points d’un diaporama, que le relevé ignore : retrouvés par leur nom', async () => {
    const dots = reviewFinding('site-consistency/navigation-missing', null, {
      message: 'Le bloc « Diapos », présent sur page-1, est absent de cette page.',
      evidence: [{ kind: 'excerpt', label: 'menu absent', value: 'Diapos' }],
    });
    const { dossier } = await compare('site-famille.html', [dots]);
    expect(await markedPixels(imagesOf(dossier)[1])).toBeGreaterThan(200);
  });

  it('étiquettes des deux champs, citées comme des faits ; champ entouré des deux côtés', async () => {
    const label = reviewFinding('site-consistency/label-inconsistent-across-pages', '#parent', {
      message: 'Étiquette « Courriel du parent » différente de celle du même champ sur page-1.',
      evidence: [
        { kind: 'excerpt', label: 'étiquette', value: 'Courriel du parent' },
        { kind: 'excerpt', label: 'étiquette sur page-1', value: 'Courriel' },
      ],
    });
    const { dossier } = await compare('site-famille.html', [label]);
    expect(dossier.items[0]?.detail).toMatchObject({ labels: ['Courriel du parent', 'Courriel'] });
    for (const image of imagesOf(dossier)) expect(await markedPixels(image)).toBeGreaterThan(200);
  });

  it('page comparée ouverte une seule fois pour plusieurs constats', async () => {
    const { dossier, asked } = await compare('site-famille.html', [moved(NAV), moved(NAV)]);
    expect(asked).toEqual(['page-1']);
    expect(dossier.items.map(({ images }) => images.length)).toEqual([2, 2]);
  });

  it('champs d’une même page : chacun entouré, étiquettes citées', async () => {
    const { dossier } = await build(`${CORPUS}/site-famille.html`, 'fields', [
      reviewFinding('site-consistency/label-inconsistent', '#parent', {
        evidence: [
          { kind: 'element', selector: '#enfant' },
          { kind: 'excerpt', label: 'étiquette', value: 'Courriel du parent' },
          { kind: 'excerpt', label: 'étiquette', value: "Courriel de l'enfant" },
        ],
      }),
    ]);
    const images = imagesOf(dossier);
    expect(images).toHaveLength(2);
    for (const image of images) {
      expect(await markedPixels(image)).toBeGreaterThan(50);
      // L'étiquette, à côté du champ, se lit en entier : image du bloc, pas du champ seul.
      expect(sizeOf(image).width).toBeGreaterThan(1000);
    }
    expect(dossier.items[0]?.detail).toMatchObject({
      labels: ['Courriel du parent', "Courriel de l'enfant"],
    });
  });

  it('systèmes de navigation : haut et bas de la page', async () => {
    const { dossier } = await build('counter-check/page.html', 'page-ends', [
      reviewFinding('site-consistency/navigation-systems-missing', null),
    ]);
    expect(dossier.images.map(({ label }) => label)).toEqual(['haut de la page', 'bas de la page']);
    expect(dossier.sharedImages).toEqual(['img-1', 'img-2']);
  });
});
