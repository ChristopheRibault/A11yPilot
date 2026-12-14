import { describe, expect, inject, it } from 'vitest';
import {
  appContext,
  axeViolationsOf,
  certainFindingsOf,
  open,
  rowsOf,
  type Page,
} from './app-helpers.ts';
import { REVIEW_ID } from './web-fixtures.ts';

// Grille de saisie préremplie (spec 5.3) : instance `review`, audit de fixture « à relire ».
// Les tests modifient la base : chacun travaille sur ses propres critères.

const web = inject('web');
const base = web.review;
const AUDIT = `/audits/${REVIEW_ID}`;
const grid = (pageId = 'page-1') => `${AUDIT}/pages/${pageId}`;
const criterion = (id: string, pageId = 'page-1') => `${grid(pageId)}/criteres/${id}`;

const save = (page: Page) => page.getByRole('button', { name: 'Enregistrer', exact: true });
const statusRadio = (page: Page, label: string) =>
  page.getByRole('group', { name: 'Statut' }).getByRole('radio', { name: label, exact: true });
const nonConformity = (page: Page, n: number) =>
  page.getByRole('group', { name: `Non-conformité ${n}`, exact: true });
const savedNotice = (page: Page) =>
  page.getByRole('status').filter({ hasText: 'Saisie enregistrée.' });

/** Ligne d'un critère dans le tableau de sa thématique : cellules en texte. */
async function gridRow(page: Page, theme: string, id: string): Promise<string[] | undefined> {
  return (await rowsOf(page, theme)).find((row) => row[0] === id);
}

describe('vue d’ensemble : accès à la grille de chaque page (spec 5.3, §6.1)', () => {
  // Spec UI.4, §5.2 : une carte par page (colonne « Critères décidés » d'un tableau avant).
  it('critères décidés par carte ; lien « Relire la page » pour les pages auditées seulement', async () => {
    const { page } = await open(base, AUDIT);
    const pages = page.getByRole('region', { name: 'Pages de l’échantillon', exact: true });
    const card = (heading: string) =>
      pages.getByRole('listitem').filter({ has: page.getByRole('heading', { name: heading }) });
    const link = (heading: string) => card(heading).getByRole('link', { name: /Relire/ });
    expect(await card('Page 1 · Accueil').textContent()).toMatch(/\d+ critères? décidés? sur 106/);
    expect(await link('Page 1 · Accueil').getAttribute('href')).toBe(grid('page-1'));
    expect(await link('Page 3').getAttribute('href')).toBe(grid('page-3'));
    expect(await link('Page 2 · Absente').count()).toBe(0);
    await link('Page 1 · Accueil').click();
    await page.waitForURL(`**${grid('page-1')}`);
  });
});

describe('grille d’une page (spec 5.3, §6.2)', () => {
  it('titres, fil d’Ariane, adresse, une section et un tableau par thématique', async () => {
    const { page, status } = await open(base, grid());
    expect(status).toBe(200);
    expect(await page.title()).toBe('Grille : Accueil – A11Y Auditor');
    expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe('Grille : Accueil');
    const breadcrumb = page.getByRole('navigation', { name: 'Fil d’Ariane' });
    expect(
      await breadcrumb.getByRole('link', { name: 'Médiathèque des Tilleuls' }).getAttribute('href'),
    ).toBe(AUDIT);
    expect(await page.getByRole('main').textContent()).toContain('https://exemple.fr/');
    expect(await page.getByRole('heading', { level: 2, name: /Images/ }).count()).toBe(1);
    expect(await page.getByRole('heading', { level: 2, name: /Consultation/ }).count()).toBe(1);
    expect(await page.getByRole('table').count()).toBe(13);
  });

  it('lignes : critère (lien), intitulé sans Markdown, proposition, constats, statut final', async () => {
    const { page } = await open(base, grid());
    const row = await gridRow(page, 'Images', '1.1');
    // `rowsOf` ramène toute suite d'espaces (insécables comprises) à une espace simple.
    expect(row).toEqual([
      '1.1',
      'Chaque image porteuse d’information a-t-elle une alternative textuelle ?',
      'Non conforme',
      '2 certains',
      'Non testé',
      // Colonne « Images » (depuis 5.4) : vide sans image.
      '',
    ]);
    expect(await gridRow(page, 'Couleurs', '3.2')).toEqual([
      '3.2',
      expect.any(String),
      'À vérifier',
      '1 à vérifier',
      'Non testé',
      '',
    ]);
    const link = page
      .getByRole('table', { name: 'Images' })
      .getByRole('link', { name: '1.1', exact: true });
    expect(await link.getAttribute('href')).toBe(criterion('1.1'));
  });

  it('filtres en GET (sans JavaScript) : propositions « non conforme » ; nombre affiché', async () => {
    const { page } = await open(base, grid(), { javaScript: false });
    await page.getByLabel('Proposition de l’outil').selectOption({ label: 'Non conforme' });
    await page.getByRole('button', { name: 'Filtrer' }).click();
    await page.waitForURL(/proposition=non_conforme/);
    expect(await page.getByRole('main').textContent()).toContain('2 critères affichés sur 106');
    expect(await page.getByRole('table').count()).toBe(2);
    expect((await rowsOf(page, 'Images')).map((r) => r[0])).toEqual(['1.1']);
    expect((await rowsOf(page, 'Navigation')).map((r) => r[0])).toEqual(['12.9']);
    // Le filtre choisi reste sélectionné.
    expect(await page.getByLabel('Proposition de l’outil').inputValue()).toBe('non_conforme');
  });

  it('filtre sans résultat : message, aucun tableau', async () => {
    const { page } = await open(base, `${grid('page-3')}?statut=NA`);
    expect(await page.getByRole('table').count()).toBe(0);
    expect(await page.getByRole('main').textContent()).toContain('Aucun critère ne correspond');
  });

  it('page non auditable ou inconnue : 404', async () => {
    expect((await open(base, grid('page-2'))).status).toBe(404);
    expect((await open(base, grid('page-9'))).status).toBe(404);
  });
});

describe('écran d’un critère (spec 5.3, §6.3)', () => {
  it('critère, tests repliés, proposition et constats regroupés, journal vide', async () => {
    const { page, status } = await open(base, criterion('1.1'));
    expect(status).toBe(200);
    expect(await page.title()).toBe('Critère 1.1 – Accueil – A11Y Auditor');
    expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe('Critère 1.1');
    const main = page.getByRole('main');
    expect(await main.textContent()).toContain(
      'Chaque image porteuse d’information a-t-elle une alternative textuelle ?',
    );
    const tests = page.locator('details').filter({ hasText: 'Tests du critère' });
    expect(await tests.getAttribute('open')).toBeNull();
    expect(await tests.textContent()).toContain('1.1.1');
    const proposal = page.getByRole('region', { name: 'Proposition de l’outil' });
    const text = (await proposal.textContent()) ?? '';
    expect(text).toContain('Non conforme');
    expect(text).toContain('Image sans alternative');
    expect(text).toContain('img.logo');
    expect(text).toContain('#x');
    expect(text).toContain('axe');
    expect(await page.getByRole('button', { name: 'Reprendre la proposition' }).count()).toBe(1);
    expect(await page.getByRole('button', { name: 'Reprendre comme non-conformité' }).count()).toBe(
      1,
    );
    expect(await statusRadio(page, 'Non testé').isChecked()).toBe(true);
    expect(await main.textContent()).toContain('Aucune décision');
  });

  it('détecteur en échec et critère sans reprise : pas de bouton « Reprendre la proposition »', async () => {
    const { page } = await open(base, criterion('10.11'));
    expect(
      await page.getByRole('region', { name: 'Proposition de l’outil' }).textContent(),
    ).toContain('reflow');
    expect(await page.getByRole('button', { name: 'Reprendre la proposition' }).count()).toBe(0);
  });

  it('navigation : précédent, suivant, retour à la grille', async () => {
    const { page } = await open(base, criterion('1.9'));
    expect(await page.getByRole('link', { name: /précédent/ }).getAttribute('href')).toBe(
      criterion('1.8'),
    );
    expect(await page.getByRole('link', { name: /suivant/ }).getAttribute('href')).toBe(
      criterion('2.1'),
    );
    expect(
      await page
        .getByRole('link', { name: /grille/i })
        .first()
        .getAttribute('href'),
    ).toBe(grid());
    const first = (await open(base, criterion('1.1'))).page;
    expect(await first.getByRole('link', { name: /précédent/ }).count()).toBe(0);
  });

  it('critère « ? », hors référentiel ou page non auditable : 404', async () => {
    for (const path of [
      criterion('14.1'),
      criterion('abc'),
      criterion('?'),
      criterion('1.1', 'page-2'),
    ]) {
      expect((await open(base, path)).status, path).toBe(404);
    }
  });
});

describe('saisie d’un critère (spec 5.3, §6.3)', () => {
  it('« Reprendre la proposition » préremplit sans enregistrer ; « Enregistrer » enregistre (origine : reprise)', async () => {
    const { page } = await open(base, criterion('1.1'));
    await page.getByRole('button', { name: 'Reprendre la proposition' }).click();
    await expect.poll(() => statusRadio(page, 'Non conforme').isChecked()).toBe(true);
    expect(await nonConformity(page, 1).getByLabel('Description').inputValue()).toBe(
      'Image sans alternative (2 éléments)\nimg.logo\n#x',
    );
    expect(await nonConformity(page, 1).getByLabel('Recommandation').inputValue()).toBe(
      'Ajouter un attribut alt.',
    );
    // Rien d'enregistré tant que l'auditeur n'a pas validé.
    const other = (await open(base, grid())).page;
    expect((await gridRow(other, 'Images', '1.1'))?.[4]).toBe('Non testé');

    await nonConformity(page, 1).getByRole('radio', { name: 'Majeur', exact: true }).check();
    await save(page).click();
    await expect.poll(() => savedNotice(page).count()).toBe(1);
    expect(await statusRadio(page, 'Non conforme').isChecked()).toBe(true);
    const journal = await rowsOf(page, 'Journal du critère');
    expect(journal).toHaveLength(1);
    expect(journal[0]?.slice(1)).toEqual([
      'Non testé',
      'Non conforme',
      'Reprise de la proposition',
      '',
    ]);
    await other.reload();
    expect((await gridRow(other, 'Images', '1.1'))?.[4]).toBe('Non conforme');
    expect(await other.getByRole('main').textContent()).toContain('1 critère décidé sur 106');
  });

  it('« Reprendre comme non-conformité » : constat ajouté au formulaire, statut inchangé', async () => {
    const { page } = await open(base, criterion('6.1'));
    await page.getByRole('button', { name: 'Reprendre comme non-conformité' }).click();
    await expect
      .poll(() => nonConformity(page, 1).getByLabel('Recommandation').inputValue())
      .toBe('Proposition de l’IA : « Lire l’article »');
    expect(await statusRadio(page, 'Non testé').isChecked()).toBe(true);
  });

  it('non-conformités : ajouter, enregistrer, supprimer', async () => {
    const { page } = await open(base, criterion('12.9'));
    await statusRadio(page, 'Non conforme').check();
    await nonConformity(page, 1).getByLabel('Description').fill('Piège dans le lecteur vidéo.');
    await page.getByRole('button', { name: 'Ajouter une non-conformité' }).click();
    await expect.poll(() => nonConformity(page, 2).count()).toBe(1);
    // Saisies conservées par l'ajout.
    expect(await nonConformity(page, 1).getByLabel('Description').inputValue()).toBe(
      'Piège dans le lecteur vidéo.',
    );
    expect(await statusRadio(page, 'Non conforme').isChecked()).toBe(true);
    await nonConformity(page, 2).getByLabel('Description').fill('Piège dans la carte.');
    await nonConformity(page, 2).getByLabel('Facile à corriger').check();
    await save(page).click();
    await expect.poll(() => savedNotice(page).count()).toBe(1);
    expect(await nonConformity(page, 2).getByLabel('Facile à corriger').isChecked()).toBe(true);

    await nonConformity(page, 1).getByLabel('Supprimer cette non-conformité').check();
    await save(page).click();
    await expect
      .poll(() => nonConformity(page, 1).getByLabel('Description').inputValue())
      .toBe('Piège dans la carte.');
    expect(await nonConformity(page, 2).count()).toBe(0);
  });

  it('statut autre que NC avec des non-conformités : signalé', async () => {
    const { page } = await open(base, criterion('12.10'));
    await statusRadio(page, 'Conforme').check();
    await nonConformity(page, 1).getByLabel('Description').fill('Gardée pour mémoire.');
    await save(page).click();
    await expect.poll(() => savedNotice(page).count()).toBe(1);
    expect(await page.getByRole('main').textContent()).toContain(
      'ne compte pas tant que le statut n’est pas « Non conforme »',
    );
  });

  it('erreur : récapitulatif qui reçoit le focus, lien vers le champ, saisies gardées', async () => {
    const { page } = await open(base, criterion('3.2'));
    await statusRadio(page, 'Non conforme').check();
    await page.getByLabel('Commentaire').fill('Contraste du pied de page.');
    await nonConformity(page, 1).getByLabel('Recommandation').fill('Foncer le gris.');
    await save(page).click();
    const summary = page.getByRole('region', { name: /Le formulaire contient 1 erreur/ });
    await expect.poll(() => summary.count()).toBe(1);
    expect(await page.title()).toBe('Erreur : Critère 3.2 – Accueil – A11Y Auditor');
    await expect
      .poll(() =>
        summary.evaluate(
          (el) => el === document.activeElement || el.contains(document.activeElement),
        ),
      )
      .toBe(true);
    expect(
      await summary
        .getByRole('link', { name: 'Décrivez cette non-conformité.' })
        .getAttribute('href'),
    ).toBe('#nc-0-description');
    expect(
      await nonConformity(page, 1).getByLabel('Description').getAttribute('aria-invalid'),
    ).toBe('true');
    expect(await page.getByLabel('Commentaire').inputValue()).toBe('Contraste du pied de page.');
    expect(await statusRadio(page, 'Non conforme').isChecked()).toBe(true);
    expect(await axeViolationsOf(page)).toEqual([]);
    // Rien d'enregistré.
    const other = (await open(base, grid())).page;
    expect((await gridRow(other, 'Couleurs', '3.2'))?.[4]).toBe('Non testé');
  });

  it('touche Entrée dans le motif : enregistre (bouton par défaut)', async () => {
    const { page } = await open(base, criterion('8.6'));
    await statusRadio(page, 'Conforme').check();
    await page.getByLabel('Motif du changement').fill('Titre vérifié.');
    await page.getByLabel('Motif du changement').press('Enter');
    await expect.poll(() => savedNotice(page).count()).toBe(1);
    expect((await rowsOf(page, 'Journal du critère'))[0]?.[4]).toBe('Titre vérifié.');
  });

  it('deux onglets : le second est refusé, sa saisie gardée, la version enregistrée montrée', async () => {
    const { context } = await appContext(base);
    const first = await context.newPage();
    const second = await context.newPage();
    await first.goto(new URL(criterion('6.2'), base).href);
    await second.goto(new URL(criterion('6.2'), base).href);
    await first.getByLabel('Commentaire').fill('Premier onglet.');
    await save(first).click();
    await expect.poll(() => savedNotice(first).count()).toBe(1);

    await second.getByLabel('Commentaire').fill('Second onglet.');
    await save(second).click();
    const summary = second.getByRole('region', { name: /Le formulaire contient 1 erreur/ });
    await expect.poll(() => summary.count()).toBe(1);
    expect(await summary.textContent()).toContain('Ce critère a été modifié dans un autre onglet.');
    expect(await second.getByLabel('Commentaire').inputValue()).toBe('Second onglet.');
    expect(
      await second.getByRole('region', { name: 'Version enregistrée' }).textContent(),
    ).toContain('Premier onglet.');
    // Nouvel envoi après comparaison : accepté.
    await save(second).click();
    await expect.poll(() => savedNotice(second).count()).toBe(1);
    expect(await second.getByLabel('Commentaire').inputValue()).toBe('Second onglet.');
  });

  it('sans JavaScript : reprise, enregistrement et passage au critère suivant', async () => {
    const { page } = await open(base, criterion('5.1'), { javaScript: false });
    await page.getByRole('button', { name: 'Reprendre la proposition' }).click();
    await page.waitForURL(/saisie=/);
    expect(await statusRadio(page, 'Non applicable').isChecked()).toBe(true);
    await page.getByRole('button', { name: 'Enregistrer et passer au critère suivant' }).click();
    await page.waitForURL(`**${criterion('5.2')}*`);
    expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe('Critère 5.2');
    expect(await savedNotice(page).count()).toBe(1);
    const other = (await open(base, grid(), { javaScript: false })).page;
    expect((await gridRow(other, 'Tableaux', '5.1'))?.[4]).toBe('Non applicable');
  });

  it('envoi depuis une autre origine : 403, rien d’enregistré', async () => {
    const response = await fetch(new URL(`${criterion('7.1')}/enregistrer`, base), {
      method: 'POST',
      headers: {
        origin: 'https://ailleurs.exemple',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: 'statut=C&revision=0&intent=enregistrer',
      redirect: 'manual',
    });
    expect(response.status).toBe(403);
    const { page } = await open(base, criterion('7.1'));
    expect(await statusRadio(page, 'Non testé').isChecked()).toBe(true);
  });
});

describe('écrans de la saisie passés au moteur de l’outil (spec 5.3, §10)', () => {
  it.each([
    ['grille', grid()],
    ['grille filtrée', `${grid()}?statut=NT&proposition=a_verifier`],
    ['critère avec constats', criterion('1.1')],
    ['critère sans constat', criterion('13.12')],
  ])(
    '%s : aucun constat certain',
    async (name, path) => {
      expect(await certainFindingsOf(name, base, path)).toEqual([]);
    },
    180_000,
  );
});
