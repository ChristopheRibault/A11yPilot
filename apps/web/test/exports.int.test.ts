import { readOds, sheetOf } from '@a11y-auditor/core/testing/unit';
import { describe, expect, inject, it } from 'vitest';
import { certainFindingsOf, open, serveFile, type Page } from './app-helpers.ts';
import { LARGE_ID, REPORT_ID, REVIEW_ID } from './web-fixtures.ts';

// Exports depuis l'écran du rapport (spec 5.7, §6.1) : instance `review`, en lecture seule.

const base = inject('web').review;
const UNKNOWN_ID = '00000000-0000-4000-8000-00000000ffff';
const report = (id: string) => `/audits/${id}/rapport`;
const grid = (id: string) => `${report(id)}/grille`;
const reportFile = (id: string) => `${report(id)}/telecharger`;
const get = (path: string) => fetch(new URL(path, base), { redirect: 'manual' });

const exportsOf = (page: Page) => page.getByRole('region', { name: 'Exports', exact: true });
const REPORT_LINK = 'Télécharger le rapport (HTML)';
const GRID_LINK = 'Télécharger la grille d’audit (ODS)';
const textOf = async (page: Page) =>
  ((await exportsOf(page).textContent()) ?? '').replace(/\s+/g, ' ');

describe('section « Exports » du rapport', () => {
  it('audit terminé : lien vers la grille, source du modèle, dérogations ; section non imprimée', async () => {
    const { page } = await open(base, report(REPORT_ID), { javaScript: false });
    const link = exportsOf(page).getByRole('link', { name: GRID_LINK });
    expect(await link.getAttribute('href')).toBe(grid(REPORT_ID));
    const text = await textOf(page);
    expect(text).toContain(
      'Grille remplie à partir du modèle officiel du RGAA 4.1.2 (DINUM, Licence Ouverte 2.0).',
    );
    expect(text).toContain(
      'La colonne « Dérogation » reste à « N » : elle est à compléter à la main.',
    );
    expect(text).not.toContain('non testés');
    await page.emulateMedia({ media: 'print' });
    expect(await page.getByText('Télécharger la grille').isVisible()).toBe(false);
  });

  it('audit à relire : critères sans décision annoncés', async () => {
    const { page } = await open(base, report(REVIEW_ID));
    expect(await exportsOf(page).getByRole('link', { name: GRID_LINK }).count()).toBe(1);
    expect(await textOf(page)).toContain('les critères sans décision sont marqués « non testés »');
  });

  it('21 pages : pas de lien, raison affichée', async () => {
    const { page } = await open(base, report(LARGE_ID));
    expect(await exportsOf(page).getByRole('link', { name: GRID_LINK }).count()).toBe(0);
    expect(await textOf(page)).toContain('prévue pour 20 pages au plus ; cet audit en compte 21.');
  });

  it('moteur de l’outil : aucun constat certain sur le rapport d’un audit de 21 pages', async () => {
    expect(await certainFindingsOf('rapport, 21 pages', base, report(LARGE_ID))).toEqual([]);
  }, 120_000);
});

describe('téléchargement de la grille', () => {
  it('fichier ODS en pièce jointe, rempli avec les décisions de l’auditeur', async () => {
    const response = await get(grid(REPORT_ID));
    expect(response.status).toBe(200);
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'content-type': 'application/vnd.oasis.opendocument.spreadsheet',
      'content-disposition': 'attachment; filename="grille-audit-maison-des-associations.ods"',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    const sheets = readOds(new Uint8Array(await response.arrayBuffer()));
    expect(sheetOf(sheets, 'Échantillon').cell('B3').text).toBe('14/12/2026');
    const page1 = sheetOf(sheets, 'P01');
    expect(page1.cell('D4').text).toBe('NC');
    expect(page1.cell('F4').text).toBe(
      [
        '1. Logo sans alternative textuelle.',
        'Recommandation : Ajouter alt="Maison des associations".',
        'Impact : Bloquant',
        'Facile à corriger',
        '',
        '2. Bandeau décoratif annoncé.',
        '',
        'Commentaire : Logo du bandeau et bandeau décoratif.',
        '',
        '1 image jointe au rapport d’audit.',
      ].join('\n'),
    );
  });

  it('grille impossible ou audit inconnu : retour à l’écran du rapport', async () => {
    for (const id of [LARGE_ID, UNKNOWN_ID]) {
      const response = await get(grid(id));
      expect(response.status, id).toBe(303);
      expect(response.headers.get('location'), id).toBe(report(id));
    }
    expect((await get(report(UNKNOWN_ID))).status).toBe(404);
  });
});

describe('téléchargement du rapport HTML', () => {
  it('lien proposé dans tous les cas, y compris quand la grille est impossible', async () => {
    for (const id of [REPORT_ID, REVIEW_ID, LARGE_ID]) {
      const { page } = await open(base, report(id), { javaScript: false });
      const link = exportsOf(page).getByRole('link', { name: REPORT_LINK });
      expect(await link.count(), id).toBe(1);
      expect(await link.getAttribute('href'), id).toBe(reportFile(id));
    }
  });

  it('pièce jointe HTML ; audit inconnu : retour au rapport', async () => {
    const response = await get(reportFile(REPORT_ID));
    expect(response.status).toBe(200);
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'content-type': 'text/html; charset=utf-8',
      'content-disposition': 'attachment; filename="rapport-audit-maison-des-associations.html"',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    const unknown = await get(reportFile(UNKNOWN_ID));
    expect(unknown.status).toBe(303);
    expect(unknown.headers.get('location')).toBe(report(UNKNOWN_ID));
  });

  it('fichier ouvert seul : image affichée, même synthèse que l’écran, aucune requête', async () => {
    const site = await serveFile(await (await get(reportFile(REPORT_ID))).text());
    const { page } = await open(site, '/fichier', { javaScript: false });
    const image = page.getByRole('img', { name: 'Logo du bandeau, sans alternative.' });
    expect(await image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
    const text = ((await page.getByRole('main').textContent()) ?? '').replace(/\s+/g, ' ');
    expect(text).toContain('86,7 % des critères du RGAA version 4.1.2 sont respectés.');
    expect(text).toContain('Logo sans alternative textuelle.');
    expect(await page.getByRole('table', { name: /^Résultats de la thématique/ }).count()).toBe(13);
  });

  it.each([
    ['audit terminé', REPORT_ID],
    ['audit à relire', REVIEW_ID],
    ['21 pages', LARGE_ID],
  ])(
    'moteur de l’outil sur le fichier, %s : aucun constat certain',
    async (name, id) => {
      const response = await get(reportFile(id));
      expect(response.status).toBe(200);
      const site = await serveFile(await response.text());
      expect(await certainFindingsOf(`rapport HTML, ${name}`, site, '/fichier')).toEqual([]);
    },
    180_000,
  );

  it('rien ne déborde à 320 px', async () => {
    const response = await get(reportFile(REPORT_ID));
    expect(response.status).toBe(200);
    const { page } = await open(await serveFile(await response.text()), '/fichier');
    await page.setViewportSize({ width: 320, height: 256 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
});
