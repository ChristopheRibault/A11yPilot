import { describe, expect, inject, it } from 'vitest';
import {
  appContext,
  axeViolationsOf,
  certainFindingsOf,
  open,
  useWideFont,
  type Page,
} from './app-helpers.ts';
import { REPORT_ID, REVIEW_ID, STATEMENT_ID } from './web-fixtures.ts';

// Mode sombre (spec UI.11) : apparence du système tant que l'interrupteur n'a pas servi, puis choix
// gardé dans le navigateur (§13).

const web = inject('web');

const LIGHT = 'rgb(255, 255, 255)';
const DARK = 'rgb(18, 26, 43)';
const STORAGE_KEY = 'allytandem-theme';

const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const themeSwitch = (page: Page) =>
  page.getByRole('banner').getByRole('button', { name: /^Mode (clair|sombre) \(passer en mode/ });
/** Interrupteur dans la position `mode` ; son nom dit aussi ce que fera le prochain clic. */
const switchShowing = (page: Page, mode: 'clair' | 'sombre') =>
  page.getByRole('banner').getByRole('button', {
    name: `Mode ${mode} (passer en mode ${mode === 'clair' ? 'sombre' : 'clair'})`,
    exact: true,
  });
/** Côté du dessin où se trouve la pastille (soleil à gauche, lune à droite). */
const thumbSide = (page: Page) =>
  themeSwitch(page).evaluate((button) => {
    const center = (el: Element | null) => {
      const box = el?.getBoundingClientRect();
      return box === undefined ? NaN : box.left + box.width / 2;
    };
    const svg = button.querySelector('svg');
    const offset = center(button.querySelector('[data-thumb]')) - center(svg);
    return offset < 0 ? 'gauche' : offset > 0 ? 'droite' : 'absente';
  });
/** Fichiers des logos affichés. */
const visibleLogos = (page: Page) =>
  page
    .getByRole('banner')
    .getByRole('img', { name: 'AllyTandem' })
    .evaluateAll((images) => images.map((image) => image.getAttribute('src')));

describe('thème : choix et apparence du système (spec UI.11, §3)', () => {
  it('sans choix : celle du système, que l’interrupteur montre et suit', async () => {
    const { page } = await open(web.full, '/');
    expect(await background(page)).toBe(LIGHT);
    expect(await switchShowing(page, 'clair').isVisible()).toBe(true);
    expect(await thumbSide(page)).toBe('gauche');
    // Le réglage du système change pendant la visite.
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(() => background(page)).toBe(DARK);
    expect(await switchShowing(page, 'sombre').isVisible()).toBe(true);
    await expect.poll(() => thumbSide(page)).toBe('droite');
  });

  it('clic : immédiat, gardé après rechargement et sur les autres écrans', async () => {
    const { page } = await open(web.full, '/');
    await themeSwitch(page).click();
    await expect.poll(() => background(page)).toBe(DARK);
    expect(await switchShowing(page, 'sombre').isVisible()).toBe(true);
    await expect.poll(() => thumbSide(page)).toBe('droite');
    await page.reload();
    expect(await background(page)).toBe(DARK);
    await page.goto(new URL('/audits', web.full).href);
    expect(await background(page)).toBe(DARK);
    expect(await switchShowing(page, 'sombre').isVisible()).toBe(true);
  });

  it('« Clair » l’emporte sur un système sombre', async () => {
    const { page } = await open(web.full, '/', { colorScheme: 'dark' });
    await themeSwitch(page).click();
    await expect.poll(() => background(page)).toBe(LIGHT);
    expect(await switchShowing(page, 'clair').isVisible()).toBe(true);
    await page.reload();
    expect(await background(page)).toBe(LIGHT);
  });

  it('choix identique au système : gardé, le système n’est plus suivi', async () => {
    const { page } = await open(web.full, '/');
    await themeSwitch(page).click();
    await expect.poll(() => background(page)).toBe(DARK);
    await themeSwitch(page).click();
    await expect.poll(() => background(page)).toBe(LIGHT);
    await page.emulateMedia({ colorScheme: 'dark' });
    expect(await background(page)).toBe(LIGHT);
    await page.reload();
    expect(await background(page)).toBe(LIGHT);
  });

  it('clavier : Entrée et Espace, le focus reste sur l’interrupteur', async () => {
    const { page } = await open(web.full, '/');
    await themeSwitch(page).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => background(page)).toBe(DARK);
    await page.keyboard.press('Space');
    await expect.poll(() => background(page)).toBe(LIGHT);
    expect(await themeSwitch(page).evaluate((el) => el === document.activeElement)).toBe(true);
  });

  it('choix appliqué avant les scripts de l’application : pas d’éclair blanc', async () => {
    const { context } = await appContext(web.full);
    const page = await context.newPage();
    await page.addInitScript((key) => localStorage.setItem(key, 'dark'), STORAGE_KEY);
    let scripts = 0;
    await page.route('**/*.js', (route) => {
      scripts += 1;
      return route.abort();
    });
    await page.goto(new URL('/', web.full).href);
    expect(scripts).toBeGreaterThan(0);
    expect(await background(page)).toBe(DARK);
    expect(await switchShowing(page, 'sombre').isVisible()).toBe(true);
    expect(await thumbSide(page)).toBe('droite');
  });

  it('écran introuvable, dessiné par le navigateur : choix appliqué, réglage présent', async () => {
    const { page } = await open(web.full, '/');
    await themeSwitch(page).click();
    await expect.poll(() => background(page)).toBe(DARK);
    await page.goto(new URL('/audits/inconnu', web.full).href);
    await expect.poll(() => background(page)).toBe(DARK);
    expect(await switchShowing(page, 'sombre').isVisible()).toBe(true);
  });

  it('valeur inconnue ou stockage refusé : apparence du système, sans erreur', async () => {
    const { context } = await appContext(web.full, { colorScheme: 'dark' });
    const unknown = await context.newPage();
    await unknown.addInitScript((key) => localStorage.setItem(key, 'fuchsia'), STORAGE_KEY);
    const refused = await context.newPage();
    await refused.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get: () => {
          throw new DOMException('Accès refusé', 'SecurityError');
        },
      });
    });
    for (const page of [unknown, refused]) {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await page.goto(new URL('/', web.full).href);
      expect(await background(page)).toBe(DARK);
      expect(await switchShowing(page, 'sombre').isVisible()).toBe(true);
      // Le choix reste possible pour l'écran en cours, même s'il ne peut pas être gardé.
      await themeSwitch(page).click();
      await expect.poll(() => background(page)).toBe(LIGHT);
      expect(errors).toEqual([]);
    }
  });

  it('sans JavaScript : apparence du système, interrupteur absent', async () => {
    const { page } = await open(web.full, '/', { javaScript: false, colorScheme: 'dark' });
    expect(await background(page)).toBe(DARK);
    const button = page.getByRole('banner').locator('button');
    expect(await button.count()).toBe(1);
    expect(await button.isVisible()).toBe(false);
  });

  it('texte à côté du dessin à 1280 px, dessous à 320 px ; rien ne déborde, police large comprise', async () => {
    const { page } = await open(web.full, '/');
    const boxes = async () => {
      const button = await themeSwitch(page).boundingBox();
      const drawing = await themeSwitch(page).locator('svg').boundingBox();
      const text = await themeSwitch(page)
        .getByText(/^Mode clair/)
        .boundingBox();
      if (button === null || drawing === null || text === null) throw new Error('invisible');
      return { button, drawing, text };
    };
    const wide = await boxes();
    expect(wide.text.x).toBeGreaterThanOrEqual(wide.drawing.x + wide.drawing.width);
    await page.setViewportSize({ width: 320, height: 640 });
    const narrow = await boxes();
    expect(narrow.text.y).toBeGreaterThanOrEqual(narrow.drawing.y + narrow.drawing.height);
    await useWideFont(page);
    for (const { button } of [wide, narrow, await boxes()])
      expect(button.height).toBeGreaterThanOrEqual(44);
    const { button } = await boxes();
    expect(button.x + button.width).toBeLessThanOrEqual(320);
  });
});

describe('thème : images et impression (spec UI.11, §5 et §6)', () => {
  it('logo : une seule version, accordée au thème', async () => {
    const { page } = await open(web.full, '/');
    expect(await visibleLogos(page)).toEqual(['/logo.png']);
    await themeSwitch(page).click();
    await expect.poll(() => visibleLogos(page)).toEqual(['/logo-sombre.png']);
    const logo = page.getByRole('banner').getByRole('img', { name: 'AllyTandem' });
    await expect
      .poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
    const home = page.getByRole('banner').getByRole('link', { name: 'AllyTandem', exact: true });
    expect(await home.getAttribute('href')).toBe('/');
  });

  it('impression : toujours claire', async () => {
    const { page } = await open(web.review, `/audits/${REPORT_ID}/rapport`, {
      colorScheme: 'light',
    });
    await themeSwitch(page).click();
    await expect.poll(() => background(page)).toBe(DARK);
    await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
    expect(await background(page)).toBe(LIGHT);
  });
});

describe('accessibilité en mode sombre (spec UI.11, §7)', () => {
  const review = `/audits/${REVIEW_ID}`;
  const screens: [string, string, string][] = [
    ['accueil', web.full, '/'],
    ['liste', web.review, '/audits'],
    ['base non configurée', web.notConfigured, '/audits'],
    ['nouvel audit', web.creation, '/audits/nouveau'],
    ['vue d’ensemble à relire', web.review, review],
    ['vue d’ensemble terminée', web.review, `/audits/${REPORT_ID}`],
    ['grille', web.review, `${review}/pages/page-1`],
    ['critère', web.review, `${review}/pages/page-1/criteres/1.1`],
    ['constats hors grille', web.review, `${review}/pages/page-1/hors-grille`],
    ['rapport', web.review, `/audits/${REPORT_ID}/rapport`],
    ['déclaration', web.review, `/audits/${STATEMENT_ID}/declaration`],
    ['saisie de la déclaration', web.review, `/audits/${STATEMENT_ID}/declaration/modifier`],
    ['introuvable', web.full, '/audits/inconnu'],
  ];

  it.each(screens)('%s : aucune violation axe, contrastes compris', async (_name, base, path) => {
    const { page } = await open(base, path, { colorScheme: 'dark' });
    expect(await background(page)).toBe(DARK);
    // Contenus repliés ouverts : leurs couleurs comptent aussi.
    await page.locator('details').evaluateAll((all) => {
      for (const details of all) (details as HTMLDetailsElement).open = true;
    });
    expect(await axeViolationsOf(page)).toEqual([]);
  });

  it('formulaire en erreur : aucune violation axe', async () => {
    const { page } = await open(web.creation, '/audits/nouveau', {
      colorScheme: 'dark',
    });
    expect(await background(page)).toBe(DARK);
    await page.locator('form').evaluate((form) => form.setAttribute('novalidate', ''));
    await page.getByRole('button', { name: 'Créer le brouillon' }).click();
    await expect
      .poll(() => page.getByLabel('Nom de l’audit').getAttribute('aria-invalid'))
      .toBe('true');
    expect(await axeViolationsOf(page)).toEqual([]);
  });

  it.each([
    ['accueil', web.full, '/'],
    ['liste', web.review, '/audits'],
    ['critère', web.review, `${review}/pages/page-1/criteres/1.1`],
  ])('%s, moteur complet : aucun constat « certain »', async (name, base, path) => {
    const options = { colorScheme: 'dark' } as const;
    expect(await certainFindingsOf(`${name}, sombre`, base, path, options)).toEqual([]);
  });
});
