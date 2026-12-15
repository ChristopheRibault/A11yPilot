import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, inject, it, onTestFinished } from 'vitest';
import { axeViolationsOf, certainFindingsOf, open, type Page } from './app-helpers.ts';
import { REPORT_ID, REVIEW_ID, STATEMENT_ID, STATEMENT_NEXT_ID } from './web-fixtures.ts';

// Déclaration d'accessibilité (spec 5.6, §5 et §7) : instance `review`. Les tests se suivent :
// `STATEMENT_ID` passe d'une saisie vide à une déclaration téléchargée, puis à une relecture reprise.

const web = inject('web');
const base = web.review;
const preview = (id: string) => `/audits/${id}/declaration`;
const edit = (id: string) => `${preview(id)}/modifier`;
const send = (id: string) => `${edit(id)}/envoi`;
const download = (id: string) => `${preview(id)}/telecharger`;

const main = (page: Page) => page.getByRole('main');
const mainText = async (page: Page) =>
  ((await main(page).textContent()) ?? '').replace(/\s+/g, ' ');
const downloadLink = (page: Page) => main(page).getByRole('link', { name: 'Télécharger (HTML)' });
/** Champ par son étiquette exacte (« Organisme » nomme aussi une section). */
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const save = (page: Page) => page.getByRole('button', { name: 'Enregistrer' }).click();
const get = (path: string) => fetch(new URL(path, base), { redirect: 'manual' });
const post = (path: string, body: Record<string, string>, origin = base) =>
  fetch(new URL(path, base), {
    method: 'POST',
    headers: { origin, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
    redirect: 'manual',
  });

/** Sert le fichier téléchargé, comme le ferait le site de l'organisme ; rend son adresse. */
async function serveFile(html: string): Promise<string> {
  const server = createServer((request, response) => {
    const found = request.url === '/declaration';
    response.writeHead(found ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
    response.end(found ? html : '');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe('accès à la déclaration (spec 5.6, §5)', () => {
  it('bouton sur la vue d’ensemble et le rapport d’un audit terminé', async () => {
    for (const path of [`/audits/${STATEMENT_ID}`, `/audits/${STATEMENT_ID}/rapport`]) {
      const { page } = await open(base, path);
      const link = main(page).getByRole('link', { name: 'Déclaration d’accessibilité' });
      expect(await link.getAttribute('href'), path).toBe(preview(STATEMENT_ID));
    }
  });

  it('audit en relecture : pas de bouton, écran qui renvoie à l’audit, ni formulaire ni fichier', async () => {
    for (const path of [`/audits/${REVIEW_ID}`, `/audits/${REVIEW_ID}/rapport`]) {
      const { page } = await open(base, path);
      const link = main(page).getByRole('link', { name: 'Déclaration d’accessibilité' });
      expect(await link.count(), path).toBe(0);
    }
    for (const path of [preview(REVIEW_ID), edit(REVIEW_ID)]) {
      const { page, status } = await open(base, path);
      expect(status, path).toBe(200);
      expect(await mainText(page)).toContain(
        'La déclaration se prépare à partir d’un audit terminé. Celui-ci est en relecture.',
      );
      expect(await page.getByRole('button', { name: 'Enregistrer' }).count()).toBe(0);
      const back = main(page).getByRole('link', { name: 'Retour à l’audit' });
      expect(await back.getAttribute('href')).toBe(`/audits/${REVIEW_ID}`);
    }
    const response = await get(download(REVIEW_ID));
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(preview(REVIEW_ID));
  });

  it('audit inconnu : 404', async () => {
    const unknown = '00000000-0000-4000-8000-00000000ffff';
    for (const path of [preview(unknown), edit(unknown)]) {
      const { page, status } = await open(base, path);
      expect(status, path).toBe(404);
      expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe('Audit introuvable');
    }
  });
});

describe('parcours sans JavaScript (spec 5.6, §4 et §5)', () => {
  it('aperçu à trous : champs manquants reliés au formulaire, téléchargement refusé', async () => {
    const { page, status } = await open(base, preview(STATEMENT_ID), { javaScript: false });
    expect(status).toBe(200);
    expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe(
      'Déclaration d’accessibilité\u00a0: Théâtre des Marronniers',
    );
    const text = await mainText(page);
    expect(text).toContain('Brouillon à relire par l’organisme');
    expect(text).toContain('[À compléter : organisme]');
    expect(text).toContain('est partiellement conforme avec le référentiel général');
    expect(text).toContain('86,7 % des critères RGAA sont respectés.');
    expect(await downloadLink(page).count()).toBe(0);
    const missing = main(page).getByRole('link', { name: 'environnement de test', exact: true });
    expect(await missing.getAttribute('href')).toBe(`${edit(STATEMENT_ID)}#environnements`);

    const response = await get(download(STATEMENT_ID));
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(preview(STATEMENT_ID));
  });

  it('formulaire : sections, valeurs proposées, environnement de test vide', async () => {
    const { page } = await open(base, edit(STATEMENT_ID), { javaScript: false });
    expect(await main(page).getByRole('heading', { level: 2 }).allTextContents()).toEqual([
      'Organisme et site',
      'Audit',
      'Contenus dérogés et exemptés',
      'Technique',
      'Contact',
    ]);
    expect(await field(page, 'Adresse du site').inputValue()).toBe('https://exemple.fr/');
    expect(await field(page, 'Date d’établissement').inputValue()).toBe('2026-12-14');
    expect(await field(page, 'Environnements de test').inputValue()).toBe('');
    expect(await mainText(page)).toContain('ne changent pas le taux de conformité');
    expect(await main(page).getByRole('link', { name: 'Annuler' }).getAttribute('href')).toBe(
      preview(STATEMENT_ID),
    );
  });

  it('valeur fausse : rien d’enregistré, erreur reliée au champ, saisies gardées', async () => {
    const { page } = await open(base, edit(STATEMENT_ID), { javaScript: false });
    await field(page, 'Organisme').fill('La Ville des Marronniers');
    await field(page, 'Adresse électronique').fill('camille');
    await page.evaluate(() => {
      document.querySelectorAll('form').forEach((form) => (form.noValidate = true));
    });
    await save(page);
    await page.waitForURL('**/declaration/modifier?saisie=*');
    expect(await page.title()).toMatch(/^Erreur : /);
    const email = field(page, 'Adresse électronique');
    expect(await email.getAttribute('aria-invalid')).toBe('true');
    expect(await email.getAttribute('aria-describedby')).toContain('contact-courriel-erreur');
    expect(await field(page, 'Organisme').inputValue()).toBe('La Ville des Marronniers');
    const { page: again } = await open(base, preview(STATEMENT_ID));
    expect(await mainText(again)).toContain('[À compléter : organisme]');
    expect(await axeViolationsOf((await open(base, page.url())).page)).toEqual([]);
  });

  it('saisie incomplète enregistrée, puis complétée, puis téléchargée', async () => {
    const { page } = await open(base, edit(STATEMENT_ID), { javaScript: false });
    await field(page, 'Organisme').fill('La Ville <des> Marronniers');
    await field(page, 'Nom du site').fill('Théâtre des Marronniers');
    await save(page);
    await page.waitForURL(`**${preview(STATEMENT_ID)}`);
    let text = await mainText(page);
    expect(text).toContain('La Ville <des> Marronniers s’engage à rendre son site internet');
    expect(text).toContain('[À compléter : contact]');
    expect(await downloadLink(page).count()).toBe(0);

    await main(page).getByRole('link', { name: 'Modifier les informations' }).click();
    await page.waitForURL(`**${edit(STATEMENT_ID)}`);
    await field(page, 'En interne').check();
    await field(page, 'Technologies utilisées').fill('HTML5\nCSS');
    await field(page, 'Environnements de test').fill('Firefox et NVDA');
    await field(page, 'Adresse électronique').fill('accessibilite@exemple.fr');
    await save(page);
    await page.waitForURL(`**${preview(STATEMENT_ID)}`);
    text = await mainText(page);
    expect(text).not.toContain('[À compléter');
    expect(text).toContain('Déclaration à mettre à jour au plus tard le 14 décembre 2029');
    expect(await downloadLink(page).getAttribute('href')).toBe(download(STATEMENT_ID));

    const response = await get(download(STATEMENT_ID));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="declaration-accessibilite.html"',
    );
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    const html = await response.text();
    expect(html).toContain('La Ville &lt;des&gt; Marronniers');
    expect(html).not.toContain('<des>');
  });

  it('enregistrée entre-temps : conflit annoncé, saisie gardée, version enregistrée intacte', async () => {
    const response = await post(send(STATEMENT_ID), {
      organisme: 'Version dépassée',
      revision: '1',
    });
    expect(response.status).toBe(303);
    const location = response.headers.get('location') ?? '';
    expect(location).toContain(`${edit(STATEMENT_ID)}?saisie=`);
    const { page } = await open(base, location);
    expect(await mainText(page)).toContain('Cette déclaration a été modifiée entre-temps');
    expect(await field(page, 'Organisme').inputValue()).toBe('Version dépassée');
    const { page: kept } = await open(base, preview(STATEMENT_ID));
    expect(await mainText(kept)).toContain('La Ville <des> Marronniers');
  });

  it('envoi depuis une autre origine : 403, rien d’enregistré', async () => {
    const body = { organisme: 'Ailleurs', revision: '2' };
    const response = await post(send(STATEMENT_ID), body, 'https://ailleurs.exemple');
    expect(response.status).toBe(403);
    const { page } = await open(base, preview(STATEMENT_ID));
    expect(await mainText(page)).not.toContain('Ailleurs');
  });

  it('nouvel audit du même site : saisie reprise et annoncée, rien d’enregistré', async () => {
    const { page } = await open(base, edit(STATEMENT_NEXT_ID));
    expect(await field(page, 'Organisme').inputValue()).toBe('La Ville <des> Marronniers');
    expect(await field(page, 'Environnements de test').inputValue()).toBe('Firefox et NVDA');
    expect(await mainText(page)).toContain('Saisie reprise de la dernière déclaration de ce site');
    const { page: screen } = await open(base, preview(STATEMENT_NEXT_ID));
    expect(await mainText(screen)).toContain('[À compléter : organisme]');
  });
});

describe('écrans et fichier passés au moteur de l’outil (spec 5.6, §7)', () => {
  it.each([
    ['aperçu complet', preview(STATEMENT_ID)],
    ['aperçu à trous', preview(REPORT_ID)],
    ['formulaire', edit(STATEMENT_ID)],
    ['déclaration indisponible', preview(REVIEW_ID)],
  ])(
    '%s : aucun constat certain',
    async (name, path) => {
      expect((await open(base, path)).status).toBe(200);
      expect(await certainFindingsOf(name, base, path)).toEqual([]);
    },
    180_000,
  );

  it('fichier téléchargé : aucun constat certain, aucun script', async () => {
    const response = await get(download(STATEMENT_ID));
    expect(response.status).toBe(200);
    const site = await serveFile(await response.text());
    const { page } = await open(site, '/declaration');
    expect(await page.getByRole('heading', { level: 1 }).allTextContents()).toEqual([
      'Déclaration d’accessibilité',
    ]);
    expect(await page.locator('script').count()).toBe(0);
    expect(await certainFindingsOf('fichier téléchargé', site, '/declaration')).toEqual([]);
  }, 180_000);

  it('rien ne déborde à 320 px : aperçu, formulaire', async () => {
    for (const path of [preview(STATEMENT_ID), edit(STATEMENT_ID)]) {
      const { page, status } = await open(base, path);
      expect(status, path).toBe(200);
      await page.setViewportSize({ width: 320, height: 256 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
});

describe('relecture reprise (spec 5.6, §4, règle 6)', () => {
  it('déclaration indisponible, envoi refusé ; saisie retrouvée à la nouvelle fin d’audit', async () => {
    expect((await post(`/audits/${STATEMENT_ID}/reprendre`, {})).status).toBe(303);
    const { page } = await open(base, preview(STATEMENT_ID));
    expect(await mainText(page)).toContain('Celui-ci est en relecture.');
    const refused = await post(send(STATEMENT_ID), { organisme: 'Trop tard', revision: '2' });
    expect(refused.status).toBe(303);
    expect(refused.headers.get('location')).toContain(`/audits/${STATEMENT_ID}?message=`);

    expect((await post(`/audits/${STATEMENT_ID}/terminer`, {})).status).toBe(303);
    const { page: back } = await open(base, preview(STATEMENT_ID));
    expect(await mainText(back)).toContain('La Ville <des> Marronniers');
    expect(await downloadLink(back).count()).toBe(1);
  });
});
