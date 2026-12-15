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

// Mode sombre (spec UI.11) : apparence du système par défaut, ou choix gardé dans le navigateur.

const web = inject('web');

const LIGHT = 'rgb(255, 255, 255)';
const DARK = 'rgb(18, 26, 43)';
const STORAGE_KEY = 'a11ypilot-theme';

const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const themeSelect = (page: Page) => page.getByRole('banner').getByLabel('Thème', { exact: true });
/** Fichiers des logos affichés. */
const visibleLogos = (page: Page) =>
  page
    .getByRole('banner')
    .getByRole('img', { name: 'A11yPilot' })
    .evaluateAll((images) => images.map((image) => image.getAttribute('src')));

describe('thème : choix et apparence du système (spec UI.11, §3)', () => {
  it('sans choix : celle du système, « Système » sélectionné', async () => {
    const light = (await open(web.full, '/')).page;
    expect(await background(light)).toBe(LIGHT);
    expect(await themeSelect(light).inputValue()).toBe('system');
    const dark = (await open(web.full, '/', { colorScheme: 'dark' })).page;
    expect(await background(dark)).toBe(DARK);
    expect(await themeSelect(dark).inputValue()).toBe('system');
  });

  it('« Sombre » : immédiat, gardé après rechargement et sur les autres écrans', async () => {
    const { page } = await open(web.full, '/');
    await themeSelect(page).selectOption('Sombre');
    await expect.poll(() => background(page)).toBe(DARK);
    await page.reload();
    expect(await background(page)).toBe(DARK);
    await expect.poll(() => themeSelect(page).inputValue()).toBe('dark');
    await page.goto(new URL('/audits', web.full).href);
    expect(await background(page)).toBe(DARK);
    await expect.poll(() => themeSelect(page).inputValue()).toBe('dark');
  });

  it('« Clair » l’emporte sur un système sombre ; « Système » le rétablit', async () => {
    const { page } = await open(web.full, '/', { colorScheme: 'dark' });
    await themeSelect(page).selectOption('Clair');
    await expect.poll(() => background(page)).toBe(LIGHT);
    await themeSelect(page).selectOption('Système');
    await expect.poll(() => background(page)).toBe(DARK);
    await page.reload();
    expect(await background(page)).toBe(DARK);
    // Le réglage du système change pendant la visite : la page le suit.
    await page.emulateMedia({ colorScheme: 'light' });
    expect(await background(page)).toBe(LIGHT);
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
  });

  it('écran introuvable, dessiné par le navigateur : choix appliqué, réglage présent', async () => {
    const { page } = await open(web.full, '/');
    await themeSelect(page).selectOption('Sombre');
    await page.goto(new URL('/audits/inconnu', web.full).href);
    await expect.poll(() => background(page)).toBe(DARK);
    expect(await themeSelect(page).isVisible()).toBe(true);
    expect(await themeSelect(page).inputValue()).toBe('dark');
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
      expect(await themeSelect(page).inputValue()).toBe('system');
      // Le choix reste possible pour l'écran en cours, même s'il ne peut pas être gardé.
      await themeSelect(page).selectOption('Clair');
      await expect.poll(() => background(page)).toBe(LIGHT);
      expect(errors).toEqual([]);
    }
  });

  it('sans JavaScript : apparence du système, réglage absent', async () => {
    const { page } = await open(web.full, '/', { javaScript: false, colorScheme: 'dark' });
    expect(await background(page)).toBe(DARK);
    expect(await themeSelect(page).count()).toBe(1);
    expect(await themeSelect(page).isVisible()).toBe(false);
  });

  it('réglage visible dans l’en-tête à 320 px, même avec une police large', async () => {
    const { page } = await open(web.full, '/');
    await useWideFont(page);
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await themeSelect(page).isVisible()).toBe(true);
    expect(await page.getByRole('banner').getByText('Thème', { exact: true }).isVisible()).toBe(
      true,
    );
    const box = await themeSelect(page).boundingBox();
    expect((box?.x ?? 999) + (box?.width ?? 999)).toBeLessThanOrEqual(320);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  });
});

describe('thème : images et impression (spec UI.11, §5 et §6)', () => {
  it('logo : une seule version, accordée au thème', async () => {
    const { page } = await open(web.full, '/');
    expect(await visibleLogos(page)).toEqual(['/logo.png']);
    await themeSelect(page).selectOption('Sombre');
    await expect.poll(() => visibleLogos(page)).toEqual(['/logo-sombre.png']);
    const logo = page.getByRole('banner').getByRole('img', { name: 'A11yPilot' });
    await expect
      .poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
    const home = page.getByRole('banner').getByRole('link', { name: 'A11yPilot', exact: true });
    expect(await home.getAttribute('href')).toBe('/');
  });

  it('impression : toujours claire', async () => {
    const { page } = await open(web.review, `/audits/${REPORT_ID}/rapport`, {
      colorScheme: 'dark',
    });
    await themeSelect(page).selectOption('Sombre');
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
