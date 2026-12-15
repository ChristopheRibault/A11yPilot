import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { CAPTURE_PAGE_1, DOM_PAGE_1 } from '@a11y-auditor/core/testing/unit';
import { describe, expect, inject, it } from 'vitest';
import { axeViolationsOf, certainFindingsOf, open, rowsOf, type Page } from './app-helpers.ts';
import { DONE_ID, EVIDENCE_ID, REVIEW_ID, SCRIPT_EXCERPT, TINY_PNG } from './web-fixtures.ts';

// Preuves (spec 5.4) : instance `review`. Audit `EVIDENCE_ID` « à relire » (capture du piège clavier
// présente, extrait HTML qui contient un script) ; audit `DONE_ID` « terminé ». Les tests qui
// ajoutent des images travaillent chacun sur leur critère.

const web = inject('web');
const base = web.review;
const AUDIT = `/audits/${EVIDENCE_ID}`;
const grid = (pageId = 'page-1', audit = AUDIT) => `${audit}/pages/${pageId}`;
const criterion = (id: string, pageId = 'page-1', audit = AUDIT) =>
  `${grid(pageId, audit)}/criteres/${id}`;
const evidence = (key: string, audit = AUDIT) => `${audit}/preuves/${key}`;

const imagesSection = (page: Page) => page.getByRole('region', { name: 'Images de l’auditeur' });
const imageField = (page: Page) =>
  page.getByLabel('Image (PNG, JPEG ou WebP, 5 Mio au plus)', { exact: false });
const captionField = (page: Page) => page.getByLabel('Légende (texte de remplacement)');
/** Récapitulatif d'erreurs (composant commun de 5.2) : région « Le formulaire contient… ». */
const errorSummary = (page: Page) =>
  page.getByRole('region', { name: /Le formulaire contient \d+ erreurs?/ });
const addButton = (page: Page) => page.getByRole('button', { name: 'Ajouter l’image' });

/** Ajoute une image sans JavaScript ; rend la page après l'envoi. */
async function upload(
  page: Page,
  file: { name: string; mimeType: string; buffer: Buffer } | null,
  caption: string,
): Promise<void> {
  // Spec UI.6, §3.7 : formulaire replié, ouvert après une erreur.
  if (!(await captionField(page).isVisible())) {
    await page.getByText('Ajouter une image', { exact: true }).click();
  }
  if (file !== null) await imageField(page).setInputFiles(file);
  await captionField(page).fill(caption);
  await addButton(page).click();
  await page.waitForLoadState('load');
}

const png = (name = 'capture.png') => ({ name, mimeType: 'image/png', buffer: TINY_PNG });

/** Fichiers d'images enregistrés pour l'audit des preuves. */
async function storedImages(): Promise<string[]> {
  const dir = join(web.reviewDataDir, 'attachments', EVIDENCE_ID);
  return existsSync(dir) ? readdir(dir) : [];
}

describe('détail des constats (spec 5.4, §3)', () => {
  it('bloc replié par règle ; constat complet : test, preuves ; niveau, recommandation et documentation sur la règle (spec UI.7, §3.3)', async () => {
    const { page } = await open(base, criterion('1.1'));
    const details = page.locator('details').filter({ hasText: 'Détail des 2 constats' });
    expect(await details.count()).toBe(1);
    expect(await details.getAttribute('open')).toBeNull();
    await details.locator('summary').click();
    const text = (await details.textContent()) ?? '';
    expect(text).toContain('Test 1.1.1');
    for (const repeated of ['Constat certain', 'Image sans alternative', 'Ajouter un attribut']) {
      expect(text, repeated).not.toContain(repeated);
    }
    expect(text).toContain('Fichier : logo.png');
    expect(text).toContain('img.logo');
    expect(text).toContain('Seconde image');
    const card = page
      .getByRole('region', { name: 'Proposition de l’outil' })
      .getByRole('listitem')
      .filter({ has: page.locator('details') });
    const ruleText = (await card.textContent()) ?? '';
    expect(ruleText).toContain('Certain');
    expect(ruleText).toContain('Image sans alternative (2 constats)');
    expect(ruleText).toContain('Ajouter un attribut alt.');
    const help = card.getByRole('link', {
      name: 'Documentation de la règle (dequeuniversity.com)',
    });
    expect(await help.getAttribute('href')).toBe(
      'https://dequeuniversity.com/rules/axe/4.14/image-alt?lang=fr',
    );
  });

  it('extrait HTML du site audité : affiché en texte, jamais interprété', async () => {
    const { page } = await open(base, criterion('1.1'));
    const dialogs: string[] = [];
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await page
      .locator('details')
      .filter({ hasText: 'Détail des 2 constats' })
      .locator('summary')
      .click();
    expect(await page.locator('code, pre').filter({ hasText: SCRIPT_EXCERPT }).count()).toBe(1);
    expect(await page.locator('main script, main img.logo').count()).toBe(0);
    expect(dialogs).toEqual([]);
  });

  it('mesure formatée en français', async () => {
    const { page } = await open(base, criterion('3.2'));
    await page
      .locator('details')
      .filter({ hasText: 'Détail du constat' })
      .locator('summary')
      .click();
    expect(await page.getByRole('main').textContent()).toContain(
      'contraste : 4,1 :1 (attendu : ≥ 4.5)',
    );
  });

  it('capture de l’outil : image dans un lien vers le fichier, texte de remplacement tiré du message', async () => {
    const { page } = await open(base, criterion('12.9'));
    await page
      .locator('details')
      .filter({ hasText: 'Détail du constat' })
      .locator('summary')
      .click();
    const image = page.getByRole('img', { name: 'Capture de l’outil : Piège au clavier' });
    expect(await image.count()).toBe(1);
    const link = page.getByRole('link').filter({ has: image });
    expect(await link.getAttribute('href')).toBe(evidence('page-1/keyboard/piege.png'));
    expect(await image.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBe(1);
  });
});

describe('fichiers de l’outil : GET /audits/<id>/preuves/<clé> (spec 5.4, §4.1)', () => {
  const get = (path: string) => fetch(new URL(path, base));

  it('capture d’un constat : PNG, en-têtes de sécurité, cache immuable', async () => {
    const response = await get(evidence('page-1/keyboard/piege.png'));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
    expect(response.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
    expect(Buffer.from(await response.arrayBuffer())).toEqual(TINY_PNG);
  });

  it('capture pleine page et DOM rendu (texte brut, jamais HTML)', async () => {
    const capture = await get(evidence('page-1/snapshot/capture.png'));
    expect(new Uint8Array(await capture.arrayBuffer())).toEqual(CAPTURE_PAGE_1);
    const dom = await get(evidence('page-1/snapshot/dom.html'));
    expect(dom.status).toBe(200);
    expect(dom.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(dom.headers.get('content-disposition')).toBe('inline; filename="dom-page-1.txt"');
    expect(await dom.text()).toBe(DOM_PAGE_1);
  });

  it('clé non citée, fichier manquant, page non auditable, audit inconnu, clé hors format : 404', async () => {
    for (const path of [
      evidence('page-1/keyboard/autre.png'),
      // Citée par la base de l'audit `REVIEW_ID`, mais jamais écrite dans son entrepôt.
      evidence('page-1/keyboard/piege.png', `/audits/${REVIEW_ID}`),
      evidence('page-2/snapshot/dom.html'),
      evidence('page-1/snapshot/dom.html', '/audits/00000000-0000-4000-8000-000000000000'),
      evidence('page-1/Snapshot/dom.html'),
      // Barre oblique encodée : un seul segment, hors du format de l'entrepôt.
      evidence('page-1%2Fsnapshot%2Fdom.html'),
      evidence('page-1'),
    ]) {
      expect((await get(path)).status, path).toBe(404);
    }
  });
});

describe('grille : preuves de la page, constats hors grille, images (spec 5.4, §4.2, §5, §6.4)', () => {
  it('section « Preuves de la page » : capture pleine page et DOM rendu', async () => {
    const { page } = await open(base, grid());
    const section = page.getByRole('region', { name: 'Preuves de la page' });
    expect(
      await section.getByRole('link', { name: 'Capture pleine page (PNG)' }).getAttribute('href'),
    ).toBe(evidence('page-1/snapshot/capture.png'));
    expect(
      await section.getByRole('link', { name: 'DOM rendu (texte)' }).getAttribute('href'),
    ).toBe(evidence('page-1/snapshot/dom.html'));
  });

  it('lien vers les constats hors grille seulement s’il y en a', async () => {
    const { page } = await open(base, grid());
    const link = page.getByRole('link', { name: 'Constats hors grille (1)' });
    expect(await link.getAttribute('href')).toBe(`${grid()}/hors-grille`);
    const { page: other } = await open(base, grid('page-3'));
    expect(await other.getByRole('link', { name: /Constats hors grille/ }).count()).toBe(0);
  });

  // Spec UI.5, §5.2 : la colonne « Images » est remplacée par une mention sous le statut final.
  it('plus de colonne « Images »', async () => {
    const { page } = await open(base, grid());
    const table = page.getByRole('table', { name: 'Critères de la thématique 1 : Images' });
    expect(await table.getByRole('columnheader', { name: 'Images' }).count()).toBe(0);
    expect(await table.getByRole('columnheader').count()).toBe(5);
  });
});

describe('constats hors grille (spec 5.4, §5)', () => {
  it('titre, phrase d’introduction, constats regroupés par règle, retour à la grille', async () => {
    const { page, status } = await open(base, `${grid()}/hors-grille`);
    expect(status).toBe(200);
    expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe(
      'Constats hors grille',
    );
    const main = (await page.getByRole('main').textContent()) ?? '';
    expect(main).toContain(
      'Ces constats ne sont rattachés à aucun critère du RGAA. Ils peuvent aider à juger un critère, mais ne changent aucune proposition.',
    );
    expect(main).toContain('Règle non rattachée');
    expect(main).toContain('axe/regle-inconnue');
    expect(
      await page
        .getByRole('button')
        .filter({ hasText: /Reprendre/ })
        .count(),
    ).toBe(0);
    expect(
      await page
        .getByRole('navigation', { name: 'Fil d’Ariane' })
        .getByRole('link', { name: 'Grille : Accueil' })
        .getAttribute('href'),
    ).toBe(grid());
  });

  it('page sans constat hors grille : message ; page non auditable ou inconnue : 404', async () => {
    const { page } = await open(base, `${grid('page-3')}/hors-grille`);
    expect(await page.getByRole('main').textContent()).toContain(
      'Aucun constat hors grille pour cette page.',
    );
    // Spec UI.7, §3.4 : retour à la grille.
    expect(
      await page
        .getByRole('region', { name: 'Aucun constat' })
        .getByRole('link', { name: 'Retour à la grille' })
        .getAttribute('href'),
    ).toBe(grid('page-3'));
    expect((await open(base, `${grid('page-2')}/hors-grille`)).status).toBe(404);
    expect((await open(base, `${grid('page-9')}/hors-grille`)).status).toBe(404);
  });
});

describe('présentation des constats hors grille (spec UI.7)', () => {
  it('en-tête, une région par règle, détail déplié, retour en haut et en bas', async () => {
    const { page } = await open(base, `${grid()}/hors-grille`);
    const main = (await page.getByRole('main').textContent()) ?? '';
    expect(main).toContain('Page 1 · Accueil');
    expect(main).toContain('1 constat, 1 règle');
    const rule = page.getByRole('region', { name: 'Règle non rattachée' });
    const text = (await rule.textContent()) ?? '';
    expect(text).toContain('À vérifier');
    expect(text).toContain('Règle axe/regle-inconnue');
    expect(await rule.getByText('#x', { exact: true }).isVisible()).toBe(true);
    const back = page.getByRole('main').getByRole('link', { name: 'Retour à la grille' });
    expect(await back.count()).toBe(2);
    for (const link of await back.all()) expect(await link.getAttribute('href')).toBe(grid());
  });

  it.each([320, 768, 1280])('rien ne déborde à %i px', async (width) => {
    const { page } = await open(base, `${grid()}/hors-grille`);
    await page.setViewportSize({ width, height: 800 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(1);
  });
});

describe('images de l’auditeur (spec 5.4, §6)', () => {
  it('sans JavaScript : ajout (fichier, image, grille), puis suppression (ligne, fichier)', async () => {
    const before = await storedImages();
    const { page } = await open(base, criterion('6.1'), { javaScript: false });
    expect(await imagesSection(page).textContent()).toContain(
      'L’image est enregistrée dès son ajout, indépendamment de la saisie ci-dessus : enregistrez d’abord votre saisie.',
    );
    expect(await imagesSection(page).textContent()).toContain(
      'Les métadonnées de l’image sont conservées.',
    );
    await upload(page, png(), 'Lien « En savoir plus » du bandeau.');
    expect(new URL(page.url()).hash).toBe('#images');
    expect(await page.getByRole('status').filter({ hasText: 'Image ajoutée.' }).count()).toBe(1);
    const image = imagesSection(page).getByRole('img', {
      name: 'Lien « En savoir plus » du bandeau.',
    });
    expect(await image.count()).toBe(1);
    // Lien dont le nom est le texte de remplacement de l'image qu'il contient.
    const href = await imagesSection(page)
      .getByRole('link', { name: 'Lien « En savoir plus » du bandeau.' })
      .getAttribute('href');
    expect(href).toMatch(new RegExp(`^${AUDIT}/images/\\d+$`));
    const served = await fetch(new URL(href ?? '', base));
    expect(served.headers.get('content-type')).toBe('image/png');
    expect(served.headers.get('cache-control')).toBe('private, no-cache');
    expect(Buffer.from(await served.arrayBuffer())).toEqual(TINY_PNG);
    const added = (await storedImages()).filter((file) => !before.includes(file));
    expect(added).toHaveLength(1);
    expect(added[0]).toMatch(/^[0-9a-f-]{36}\.png$/);

    const { page: gridPage } = await open(base, grid());
    const row = (await rowsOf(gridPage, 'Critères de la thématique 6 : Liens')).find(
      (cells) => cells[0] === '6.1',
    );
    // Spec UI.5, §5.2 : « 1 image » sous le statut final (colonne « Images » avant).
    expect(row?.at(-1)).toMatch(/ 1 image$/);

    await imagesSection(page)
      .getByRole('button', { name: 'Supprimer l’image : Lien « En savoir plus » du bandeau.' })
      .click();
    await page.waitForLoadState('load');
    expect(await page.getByRole('status').filter({ hasText: 'Image supprimée.' }).count()).toBe(1);
    expect(await imagesSection(page).getByRole('img').count()).toBe(0);
    expect(await storedImages()).toEqual(before);
    expect((await fetch(new URL(href ?? '', base))).status).toBe(404);
  });

  it('erreurs : récapitulatif, message sous le champ, légende gardée, rien d’enregistré', async () => {
    const before = await storedImages();
    const { page } = await open(base, criterion('8.2'), { javaScript: false });
    const adding = page.locator('details').filter({ hasText: 'Ajouter une image' });
    expect(await adding.getAttribute('open')).toBeNull();
    const pdf = { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('%PDF-1.7\n') };
    await upload(page, pdf, 'Ma légende');
    expect(await errorSummary(page).textContent()).toContain(
      'Format refusé : seules les images PNG, JPEG et WebP sont acceptées.',
    );
    expect(await adding.getAttribute('open')).not.toBeNull();
    expect(await captionField(page).inputValue()).toBe('Ma légende');
    expect(await imageField(page).getAttribute('aria-invalid')).toBe('true');

    await upload(page, png(), '   ');
    expect(await errorSummary(page).textContent()).toContain('Indiquez une légende.');

    await upload(page, null, 'Sans fichier');
    expect(await errorSummary(page).textContent()).toContain('Choisissez une image.');

    const heavy = Buffer.alloc(5 * 1024 * 1024 + 1);
    TINY_PNG.copy(heavy);
    await upload(page, { name: 'lourde.png', mimeType: 'image/png', buffer: heavy }, 'Lourde');
    expect(await errorSummary(page).textContent()).toContain('Image trop lourde : 5 Mio au plus.');
    expect(await imagesSection(page).getByRole('img').count()).toBe(0);
    expect(await storedImages()).toEqual(before);
  });

  it('audit « terminé » : ni formulaire d’ajout ni bouton de suppression', async () => {
    const { page, status } = await open(base, criterion('1.1', 'page-1', `/audits/${DONE_ID}`));
    expect(status).toBe(200);
    expect(await imagesSection(page).count()).toBe(1);
    expect(await addButton(page).count()).toBe(0);
    expect(await imagesSection(page).getByRole('button').count()).toBe(0);
    expect(await imagesSection(page).textContent()).toContain('Aucune image.');
  });

  it('envoi depuis une autre origine : 403, rien d’enregistré', async () => {
    const before = await storedImages();
    const form = new FormData();
    form.set('image', new File([new Uint8Array(TINY_PNG)], 'capture.png', { type: 'image/png' }));
    form.set('legende', 'Venue d’ailleurs');
    const response = await fetch(new URL(`${criterion('8.3')}/images`, base), {
      method: 'POST',
      body: form,
      headers: { Origin: 'https://exemple.fr' },
      redirect: 'manual',
    });
    expect(response.status).toBe(403);
    expect(await storedImages()).toEqual(before);
  });

  it('image inconnue ou d’un autre audit : 404', async () => {
    expect((await fetch(new URL(`${AUDIT}/images/999999`, base))).status).toBe(404);
    expect((await fetch(new URL(`${AUDIT}/images/abc`, base))).status).toBe(404);
  });
});

describe('écrans des preuves passés au moteur de l’outil (spec 5.4, §7)', () => {
  it('écran d’un critère avec capture, constats hors grille, grille : aucun constat certain', async () => {
    expect(await certainFindingsOf('critère 12.9', base, criterion('12.9'))).toEqual([]);
    expect(await certainFindingsOf('hors grille', base, `${grid()}/hors-grille`)).toEqual([]);
    expect(
      await certainFindingsOf('hors grille vide', base, `${grid('page-3')}/hors-grille`),
    ).toEqual([]);
    expect(await certainFindingsOf('grille', base, grid())).toEqual([]);
  });

  it('écran d’un critère, constats dépliés et image ajoutée : aucune violation axe', async () => {
    const { page } = await open(base, criterion('10.7'));
    await upload(page, png('focus.png'), 'Focus invisible sur le menu.');
    await page.locator('details').evaluateAll((all) => {
      for (const details of all) details.setAttribute('open', '');
    });
    expect(await axeViolationsOf(page)).toEqual([]);
  });
});
