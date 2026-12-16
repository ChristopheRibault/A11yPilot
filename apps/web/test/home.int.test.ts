import { describe, expect, inject, it } from 'vitest';
import { coverageSummary } from '../src/server/services/coverage.ts';
import { open, rowsOf } from './app-helpers.ts';

// Page d'accueil (spec UI.10) : la même pour tous, quel que soit l'état des données. Accessibilité et
// affichage à 320 px : avec les autres écrans (app.int.test.ts, ui.int.test.ts).

const web = inject('web');
const { counts } = coverageSummary();

describe('page d’accueil : / (spec UI.10)', () => {
  it('titre, parties dans l’ordre, actions', async () => {
    const { page, status } = await open(web.full, '/');
    expect(status).toBe(200);
    expect(await page.title()).toBe('AllyTandem : préparer un audit RGAA');
    const main = page.getByRole('main');
    expect(await main.getByRole('heading', { level: 1 }).textContent()).toBe(
      'Préparez vos audits RGAA, gardez la décision',
    );
    expect(await main.getByRole('heading', { level: 2 }).allTextContents()).toEqual([
      'Comment ça marche',
      'Ce que l’outil vérifie',
      'La place de l’IA',
      'Pour qui ?',
    ]);
    const list = main.getByRole('link', { name: 'Voir les audits', exact: true });
    expect(await list.getAttribute('href')).toBe('/audits');
    expect(await list.getAttribute('data-variant')).toBe('primary');
    const create = main.getByRole('link', { name: 'Nouvel audit', exact: true });
    expect(await create.getAttribute('href')).toBe('/audits/nouveau');
    expect(await create.getAttribute('data-variant')).toBe('secondary');
    expect(await main.textContent()).toContain('Ce n’est pas un audit officiel.');
  });

  it('cinq étapes dans une liste ordonnée', async () => {
    const { page } = await open(web.full, '/');
    const steps = page.getByRole('region', { name: 'Comment ça marche' }).locator('ol > li');
    expect(await steps.getByRole('heading', { level: 3 }).allTextContents()).toEqual([
      'Choisir les pages',
      'Lancer l’analyse',
      'Lire les propositions',
      'Décider',
      'Conclure',
    ]);
  });

  it('couverture : décomptes, puis détail par thématique replié', async () => {
    const { page } = await open(web.full, '/');
    const region = page.getByRole('region', { name: 'Ce que l’outil vérifie' });
    const text = ((await region.textContent()) ?? '').replace(/\s+/g, ' ');
    expect(text).toContain(`${counts.covered} critères sur ${counts.total}`);
    expect(text).toContain(`${counts.automatic} par des contrôles automatiques`);
    expect(text).toContain(`${counts.ai} par l’IA, si elle est configurée`);
    expect(text).toContain(`${counts.sample} en comparant les pages d’un échantillon`);
    expect(text).toContain(`Les ${counts.manual} autres se vérifient à la main`);
    expect(await region.getByRole('table').count()).toBe(0);
    await region.getByText('Détail par thématique').click();
    const rows = await rowsOf(page, 'Critères par thématique et mode de vérification');
    expect(rows).toHaveLength(13);
    expect(rows[5]).toEqual(['6. Liens', '6.2', '6.1', '—', '—']);
  });

  it('même contenu avec des audits, sans base et sans configuration ; aucune donnée', async () => {
    const contents: (string | null)[] = [];
    for (const base of [web.full, web.noDatabase, web.notConfigured]) {
      const { page, status } = await open(base, '/', { javaScript: false });
      expect(status).toBe(200);
      contents.push(await page.locator('body').textContent());
    }
    expect(contents[1]).toBe(contents[0]);
    expect(contents[2]).toBe(contents[0]);
    expect(contents[0]).not.toContain('A11Y_DATA_DIR');
  });
});
