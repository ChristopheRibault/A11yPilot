import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openSqliteAuditRepository } from '@allytandem/core/store';
import { describe, expect, inject, it } from 'vitest';
import { axeViolationsOf, certainFindingsOf, open, type Page } from './app-helpers.ts';
import { CORRUPT_ID, REVIEW_ID } from './web-fixtures.ts';

// Pages d'état (spec UI.9) : introuvable, base inutilisable, erreur imprévue.

const web = inject('web');
const UNKNOWN = '/audits/00000000-0000-4000-8000-00000000ffff';
const AUDIT = `/audits/${REVIEW_ID}`;

const h1 = (page: Page) => page.getByRole('heading', { level: 1 }).textContent();
const mainLink = (page: Page, name: string) =>
  page.getByRole('main').getByRole('link', { name, exact: true });
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

describe('introuvable (spec UI.9, §3.2)', () => {
  // Avec JavaScript seulement : Next laisse le navigateur dessiner un 404 levé par un écran (spec UI.9, §7).
  it('page ou critère inconnu, page non auditable : 404, titres justes, retour à l’audit', async () => {
    for (const path of [
      '/pages/page-9',
      '/pages/page-2',
      '/pages/page-9/hors-grille',
      '/pages/page-9/criteres/1.1',
      '/pages/page-1/criteres/99.9',
    ]) {
      const { page, status } = await open(web.review, `${AUDIT}${path}`);
      expect(status, path).toBe(404);
      expect(await h1(page), path).toBe('Page ou critère introuvable');
      expect(await page.title(), path).toBe('Page ou critère introuvable – AllyTandem');
      expect(await mainLink(page, 'Retour à l’audit').getAttribute('href'), path).toBe(AUDIT);
      expect(await mainLink(page, 'Liste des audits').getAttribute('href'), path).toBe('/audits');
    }
  });

  it('audit inconnu, quel que soit l’écran demandé : 404 « Audit introuvable »', async () => {
    for (const path of [
      '',
      '/modifier',
      '/supprimer',
      '/rapport',
      '/pages/page-1',
      '/pages/page-1/hors-grille',
      '/pages/page-1/criteres/1.1',
    ]) {
      const { page, status } = await open(web.review, `${UNKNOWN}${path}`);
      expect(status, path).toBe(404);
      expect(await h1(page), path).toBe('Audit introuvable');
      expect(await page.title(), path).toBe('Audit introuvable – AllyTandem');
      expect(await mainLink(page, 'Retour à l’audit').count(), path).toBe(0);
      expect(await mainLink(page, 'Liste des audits').count(), path).toBe(1);
    }
  });

  it('aucune violation axe, rien ne déborde à 320 px', async () => {
    for (const path of ['/nulle-part', UNKNOWN, `${AUDIT}/pages/page-9`]) {
      const { page } = await open(web.review, path);
      expect(await axeViolationsOf(page), path).toEqual([]);
      await page.setViewportSize({ width: 320, height: 800 });
      expect(await overflow(page), path).toBeLessThanOrEqual(1);
    }
  });
});

describe('écrans d’audit sans base utilisable (spec UI.9, §3.4)', () => {
  it.each([
    ['', 'Audit'],
    ['/rapport', 'Rapport d’audit'],
    ['/pages/page-1', 'Grille'],
    ['/pages/page-1/criteres/1.1', 'Critère'],
  ])('%s : fil d’Ariane vers la liste', async (path, title) => {
    const { page } = await open(web.notConfigured, `${AUDIT}${path}`);
    const crumbs = page.getByRole('navigation', { name: 'Fil d’Ariane' });
    expect(await crumbs.getByRole('link', { name: 'Audits' }).getAttribute('href')).toBe('/audits');
    expect(await crumbs.getByText(title, { exact: true }).count()).toBe(1);
    expect(await h1(page)).toBe(title);
    await page.setViewportSize({ width: 320, height: 800 });
    expect(await overflow(page)).toBeLessThanOrEqual(1);
  });

  it('audit corrompu, non configuré : aucun constat « certain »', async () => {
    expect(await certainFindingsOf('corrompu', web.corrupt, `/audits/${CORRUPT_ID}`)).toEqual([]);
    expect(await certainFindingsOf('non configuré', web.notConfigured, AUDIT)).toEqual([]);
  }, 180_000);
});

// Une base inutilisable est réexaminée à chaque requête : une seule instance suffit. La dernière base
// s'ouvre (et reste ouverte) : ce test est le dernier.
describe('base inutilisable, puis erreur imprévue (spec UI.9, §3.3 et §3.5)', () => {
  const file = join(web.statesDataDir, 'audits.db');

  it('fichier illisible, puis base plus récente : un écran par cause', async () => {
    await writeFile(file, 'ceci n’est pas une base SQLite, vraiment pas du tout');
    const unreadable = (await open(web.states, '/audits')).page;
    expect(await unreadable.getByRole('heading', { name: 'Base d’audits illisible' }).count()).toBe(
      1,
    );

    await rm(file);
    const db = new DatabaseSync(file);
    db.exec('PRAGMA user_version = 99');
    db.close();
    const newer = (await open(web.states, '/audits')).page;
    expect(
      await newer.getByRole('heading', { name: 'Base créée par une version plus récente' }).count(),
    ).toBe(1);
    await rm(file);
  });

  it('erreur imprévue (table supprimée à la main) : 500, notre écran, sans détail technique', async () => {
    await rm(file, { force: true });
    openSqliteAuditRepository(file).close();
    const db = new DatabaseSync(file);
    db.exec('PRAGMA foreign_keys = OFF; DROP TABLE audit');
    db.close();
    const { page, status } = await open(web.states, '/audits');
    expect(status).toBe(500);
    await page.getByRole('heading', { level: 1, name: 'Une erreur est survenue' }).waitFor();
    expect(await page.title()).toBe('Une erreur est survenue – AllyTandem');
    expect(await page.getByRole('main').textContent()).not.toContain('no such table');
    expect(await mainLink(page, 'Liste des audits').getAttribute('href')).toBe('/audits');
    expect(await axeViolationsOf(page)).toEqual([]);
    const reloaded = page.waitForResponse((response) => response.url() === page.url());
    await page.getByRole('button', { name: 'Réessayer' }).click();
    expect((await reloaded).status()).toBe(500);
  });
});
