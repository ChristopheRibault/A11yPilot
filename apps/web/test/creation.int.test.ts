import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fixtureUrl } from '@allytandem/core/testing';
import { describe, expect, inject, it } from 'vitest';
import {
  axeViolationsOf,
  cardHeadingsOf,
  cardsOf,
  certainFindingsOf,
  open,
  rowsOf,
  type Page,
} from './app-helpers.ts';
import { CORRUPT_ID } from './web-fixtures.ts';

const web = inject('web');
const base = web.creation;

/** Une ligne « page » du formulaire : groupe « Page n ». */
const pageRow = (page: Page, n: number) => page.getByRole('group', { name: `Page ${n}` });

/** Remplit le formulaire (nom, auditeur, pages) sans l'envoyer. */
async function fill(
  page: Page,
  values: {
    name: string;
    auditor?: string;
    pages: { url: string; label?: string; type?: string }[];
  },
) {
  await page.getByLabel('Nom de l’audit').fill(values.name);
  if (values.auditor !== undefined)
    await page.getByLabel('Auditeur ou auditrice').fill(values.auditor);
  for (const [index, entry] of values.pages.entries()) {
    const row = pageRow(page, index + 1);
    await row.getByLabel('Adresse').fill(entry.url);
    if (entry.label !== undefined) await row.getByLabel('Libellé').fill(entry.label);
    if (entry.type !== undefined)
      await row.getByLabel('Type de page').selectOption({ label: entry.type });
  }
}

/** Crée un brouillon par le formulaire ; rend son identifiant (adresse de la vue d'ensemble). */
async function createDraft(page: Page, name: string, urls: string[]): Promise<string> {
  await page.goto(new URL('/audits/nouveau', base).href);
  await fill(page, { name, pages: urls.map((url) => ({ url })) });
  await page.getByRole('button', { name: 'Créer le brouillon' }).click();
  await page.waitForURL(/\/audits\/[0-9a-f-]{36}$/);
  return new URL(page.url()).pathname.split('/').at(-1) ?? '';
}

const status = (page: Page) => page.getByTestId('audit-status').textContent();

describe('nouvel audit : formulaire (spec 5.2, §6.1)', () => {
  it('accès depuis l’écran « Aucun audit enregistré » ; base pas encore créée', async () => {
    const { page } = await open(base, '/audits');
    expect(existsSync(join(web.creationDataDir, 'audits.db'))).toBe(false);
    // Spec UI.1, §5.3 : bouton « Créer un audit » de l'état vide.
    await page.getByRole('main').getByRole('link', { name: 'Créer un audit' }).click();
    await page.waitForURL('**/audits/nouveau');
    expect(await page.title()).toBe('Nouvel audit – AllyTandem');
  });

  // Spec UI.2, §4 : 3 lignes de pages au départ (5 avant).
  it('champs étiquetés, 3 lignes de pages, IA non configurée annoncée', async () => {
    const { page, status: code } = await open(base, '/audits/nouveau');
    expect(code).toBe(200);
    expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe('Nouvel audit');
    expect(await page.getByLabel('Nom de l’audit').getAttribute('required')).not.toBeNull();
    expect(await page.getByLabel('Auditeur ou auditrice').count()).toBe(1);
    expect(await page.getByRole('group', { name: /^Page \d+$/ }).count()).toBe(3);
    const first = pageRow(page, 1);
    expect(await first.getByLabel('Adresse').getAttribute('type')).toBe('url');
    expect(await first.getByLabel('Type de page').inputValue()).toBe('autre');
    expect(await page.getByText('L’IA n’est pas configurée', { exact: false }).count()).toBe(1);
    expect(await page.getByLabel('Ne pas utiliser l’IA').count()).toBe(0);
  });

  it('sections titrées, aides à la saisie, « Annuler » vers la liste (spec UI.2, §4)', async () => {
    const { page } = await open(base, '/audits/nouveau');
    const main = page.getByRole('main');
    const headings = await main.getByRole('heading', { level: 2 }).allTextContents();
    expect(headings).toEqual([
      'Informations',
      'Pages de l’échantillon',
      'Intelligence artificielle',
    ]);
    const name = page.getByLabel('Nom de l’audit');
    expect(await name.getAttribute('aria-describedby')).toBe('name-aide');
    expect(await page.locator('[id="name-aide"]').textContent()).toBe(
      'Par exemple le nom du site ou du service audité.',
    );
    const pages = main.getByRole('region', { name: 'Pages de l’échantillon' });
    // Spec UI.2, §9.1 : boutons de ligne (le texte « videz son adresse » est remplacé).
    expect(await pages.textContent()).toContain('la montent, la descendent ou la retirent');
    expect(await pages.textContent()).toContain('https://exemple.fr/contact');
    const cancel = main.getByRole('link', { name: 'Annuler' });
    expect(await cancel.getAttribute('href')).toBe('/audits');
    expect(await cancel.getAttribute('data-variant')).toBe('secondary');
  });

  it('« Ajouter une page » : une ligne de plus, saisies conservées (sans JavaScript)', async () => {
    // Sans JavaScript explicite : avec, la ligne est ajoutée sans envoi (test suivant).
    const { page } = await open(base, '/audits/nouveau', { javaScript: false });
    await fill(page, {
      name: 'Brouillon en cours de saisie',
      pages: [{ url: 'https://exemple.fr/' }],
    });
    await page.getByRole('button', { name: 'Ajouter une page' }).click();
    await expect.poll(() => page.getByRole('group', { name: /^Page \d+$/ }).count()).toBe(4);
    expect(await page.getByLabel('Nom de l’audit').inputValue()).toBe(
      'Brouillon en cours de saisie',
    );
    expect(await pageRow(page, 1).getByLabel('Adresse').inputValue()).toBe('https://exemple.fr/');
    // Spec UI.2, §8 : la nouvelle ligne reçoit le focus (la page s'y place au lieu du haut). Attente :
    // le navigateur applique `autofocus` après l'affichage de la page.
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('page-3-url');
  });

  it('« Ajouter une page » avec JavaScript : ligne ajoutée sur place, sans envoi (spec UI.2, §8)', async () => {
    const { page } = await open(base, '/audits/nouveau');
    // Attente de la prise en charge par React (bouton actif côté client).
    await page.waitForFunction(() => document.querySelector('[data-enhanced="pages"]') !== null);
    const before = page.url();
    await pageRow(page, 1).getByLabel('Adresse').fill(fixtureUrl('site/accueil.html'));
    const add = page.getByRole('button', { name: 'Ajouter une page' });
    await add.scrollIntoViewIfNeeded();
    const scrolled = await page.evaluate(() => window.scrollY);
    expect(scrolled).toBeGreaterThan(0);
    await add.click();
    await expect.poll(() => page.getByRole('group', { name: /^Page \d+$/ }).count()).toBe(4);
    expect(page.url()).toBe(before);
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('page-3-url');
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    expect(await pageRow(page, 1).getByLabel('Adresse').inputValue()).toBe(
      fixtureUrl('site/accueil.html'),
    );
    // La ligne ajoutée est envoyée avec le formulaire.
    await page.getByLabel('Nom de l’audit').fill('Ligne ajoutée sur place');
    await pageRow(page, 4).getByLabel('Adresse').fill(fixtureUrl('site/rubrique-1.html'));
    await page.getByRole('button', { name: 'Créer le brouillon' }).click();
    await page.waitForURL(/\/audits\/[0-9a-f-]{36}$/);
    // Spec UI.4, §5.2 : pages prévues en cartes (tableau avant).
    expect(await cardHeadingsOf(page, 'Pages prévues')).toEqual(['Page 1', 'Page 2']);
  });

  it('retirer et déplacer une page avec JavaScript : sur place, focus, annonce (spec UI.2, §9.2)', async () => {
    const { page } = await open(base, '/audits/nouveau');
    await page.waitForFunction(() => document.querySelector('[data-enhanced="pages"]') !== null);
    const before = page.url();
    const [a, b, c] = ['site/accueil.html', 'site/rubrique-1.html', 'site/rubrique-2.html'].map(
      (path) => fixtureUrl(path),
    );
    await fill(page, {
      name: 'Ordre des pages',
      pages: [{ url: a ?? '' }, { url: b ?? '' }, { url: c ?? '' }],
    });
    const urls = () =>
      page
        .getByRole('group', { name: /^Page \d+$/ })
        .evaluateAll((groups) => groups.map((group) => group.querySelector('input')?.value));
    const status = page.getByRole('status');

    await page.getByRole('button', { name: 'Retirer la page 2' }).click();
    await expect.poll(urls).toEqual([a, c]);
    expect(page.url()).toBe(before);
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('page-1-url');
    await expect.poll(() => status.textContent()).toBe('Page 2 retirée.');

    await page.getByRole('button', { name: 'Monter la page 2' }).click();
    await expect.poll(urls).toEqual([c, a]);
    // La ligne est en tête : plus de « Monter », le focus passe à « Descendre ».
    expect(
      await page.evaluate(() => document.activeElement?.textContent?.replace(/\s+/g, ' ').trim()),
    ).toBe('↓ Descendre la page 1');
    await expect.poll(() => status.textContent()).toBe('Page 2 déplacée en position 1.');

    await page.getByRole('button', { name: 'Créer le brouillon' }).click();
    await page.waitForURL(/\/audits\/[0-9a-f-]{36}$/);
    // Spec UI.4, §5.2 : pages prévues en cartes (tableau avant).
    const planned = await cardsOf(page, 'Pages prévues');
    expect(
      planned.map((text) => [a, c].find((url) => url !== undefined && text.includes(url))),
    ).toEqual([c, a]);
  });

  it('boutons de ligne : ni « Monter » en tête, ni « Descendre » en fin, ni « Retirer » seul', async () => {
    const { page } = await open(base, '/audits/nouveau');
    await page.waitForFunction(() => document.querySelector('[data-enhanced="pages"]') !== null);
    const buttons = () =>
      page
        .getByRole('group', { name: /^Page \d+$/ })
        .getByRole('button')
        .evaluateAll((all) => all.map((button) => button.textContent?.replace(/^\S+\s*/, '')));
    expect(await buttons()).toEqual([
      'Descendre la page 1',
      'Retirer la page 1',
      'Monter la page 2',
      'Descendre la page 2',
      'Retirer la page 2',
      'Monter la page 3',
      'Retirer la page 3',
    ]);
    await page.getByRole('button', { name: 'Retirer la page 3' }).click();
    await page.getByRole('button', { name: 'Retirer la page 2' }).click();
    await expect.poll(buttons).toEqual([]);
  });

  it('retirer et déplacer une page sans JavaScript : envoi, ordre et focus (spec UI.2, §9.3)', async () => {
    const { page } = await open(base, '/audits/nouveau', { javaScript: false });
    await fill(page, {
      name: 'Sans JavaScript',
      pages: [
        { url: 'https://exemple.fr/a' },
        { url: 'https://exemple.fr/b' },
        { url: 'https://exemple.fr/c' },
      ],
    });
    const urls = () =>
      page
        .getByRole('group', { name: /^Page \d+$/ })
        .evaluateAll((groups) => groups.map((group) => group.querySelector('input')?.value));
    await page.getByRole('button', { name: 'Retirer la page 1' }).click();
    // Pas de ligne vide ajoutée après une action (sinon la ligne retirée réapparaîtrait).
    await expect.poll(urls).toEqual(['https://exemple.fr/b', 'https://exemple.fr/c']);
    // `autofocus` s'applique au rendu suivant le chargement : attente.
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('page-0-url');
    await page.getByRole('button', { name: 'Descendre la page 1' }).click();
    await expect.poll(urls).toEqual(['https://exemple.fr/c', 'https://exemple.fr/b']);
    // `autofocus` s'applique au rendu suivant le chargement : attente.
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('page-1-url');
    expect(await page.getByLabel('Nom de l’audit').inputValue()).toBe('Sans JavaScript');
  });

  it('erreurs : récapitulatif en tête qui reçoit le focus, liens vers les champs, champs signalés', async () => {
    const { page } = await open(base, '/audits/nouveau');
    // Validation du navigateur contournée : c'est la validation du serveur qui est testée.
    await page.locator('form').evaluate((form) => form.setAttribute('novalidate', ''));
    await fill(page, { name: '', pages: [{ url: 'exemple.fr' }] });
    await page.getByRole('button', { name: 'Créer le brouillon' }).click();
    const summary = page.getByRole('region', { name: /Le formulaire contient 2 erreurs/ });
    await expect.poll(() => summary.count()).toBe(1);
    expect(await page.title()).toBe('Erreur : Nouvel audit – AllyTandem');
    // Focus posé au chargement : `autofocus` sans JavaScript, après l'hydratation sinon.
    await expect
      .poll(() =>
        summary.evaluate(
          (el) => el === document.activeElement || el.contains(document.activeElement),
        ),
      )
      .toBe(true);
    expect(
      await summary.getByRole('link', { name: 'Indiquez le nom de l’audit.' }).getAttribute('href'),
    ).toBe('#name');
    const name = page.getByLabel('Nom de l’audit');
    expect(await name.getAttribute('aria-invalid')).toBe('true');
    // Spec UI.2, §5.3 : aide et erreur reliées au champ ; l'erreur est le dernier identifiant.
    const describedBy = ((await name.getAttribute('aria-describedby')) ?? '').split(' ');
    expect(describedBy).toEqual(['name-aide', 'name-erreur']);
    expect(await page.locator('[id="name-erreur"]').textContent()).toContain(
      'Indiquez le nom de l’audit.',
    );
    const url = pageRow(page, 1).getByLabel('Adresse');
    expect(await url.getAttribute('aria-invalid')).toBe('true');
    expect(await url.inputValue()).toBe('exemple.fr');
    expect(await axeViolationsOf(page)).toEqual([]);
  });
});

describe('brouillon : création, modification, suppression (spec 5.2, §6.2)', () => {
  it('création : base créée, vue du brouillon avec ses pages prévues et ses actions', async () => {
    const { page } = await open(base, '/audits/nouveau');
    await fill(page, {
      name: 'Fixtures du site',
      auditor: 'Camille',
      pages: [
        { url: fixtureUrl('site/accueil.html'), label: 'Accueil', type: 'Accueil' },
        { url: fixtureUrl('site/rubrique-1.html') },
      ],
    });
    await page.getByRole('button', { name: 'Créer le brouillon' }).click();
    await page.waitForURL(/\/audits\/[0-9a-f-]{36}$/);
    expect(existsSync(join(web.creationDataDir, 'audits.db'))).toBe(true);
    expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe('Fixtures du site');
    expect(await status(page)).toBe('Brouillon');
    expect(await page.getByRole('main').textContent()).toContain('Camille');
    // Spec UI.4, §5.2 : pages prévues en cartes (tableau avant) ; l'adresse n'est plus répétée en titre.
    expect(await cardHeadingsOf(page, 'Pages prévues')).toEqual(['Page 1 · Accueil', 'Page 2']);
    const planned = await cardsOf(page, 'Pages prévues');
    expect(planned[0]).toContain(fixtureUrl('site/accueil.html'));
    // Type « Autre » : le formulaire enregistre toujours un type (« Autre » par défaut).
    expect(planned[1]).toContain(fixtureUrl('site/rubrique-1.html'));
    expect(planned[1]).toContain('Autre');
    // Spec UI.4, §5.1 : actions de l'état dans l'en-tête, sans liste à puces.
    const main = page.getByRole('main');
    const launch = main.getByRole('button', { name: 'Lancer l’audit' });
    expect(await launch.getAttribute('data-variant')).toBe('primary');
    expect(await main.getByRole('link', { name: 'Modifier' }).getAttribute('data-variant')).toBe(
      'secondary',
    );
    expect(
      await main.getByRole('link', { name: 'Supprimer le brouillon' }).getAttribute('data-variant'),
    ).toBe('secondary');
    expect(await main.getByRole('listitem').filter({ hasText: 'Modifier' }).count()).toBe(0);
    const title = await main.getByRole('heading', { level: 1 }).boundingBox();
    const box = await launch.boundingBox();
    if (title === null || box === null) throw new Error('titre ou bouton invisible');
    expect(box.y).toBeLessThan(title.y + title.height);
    expect(
      await page.getByTestId('audit-status').locator('[data-tone]').getAttribute('data-tone'),
    ).toBe('neutral');
  });

  it('modification : formulaire prérempli, nouveau nom enregistré', async () => {
    const { page } = await open(base, '/audits');
    const id = await createDraft(page, 'Avant modification', [fixtureUrl('site/accueil.html')]);
    await page.getByRole('link', { name: 'Modifier' }).click();
    await page.waitForURL(`**/audits/${id}/modifier`);
    // Spec UI.3, §5.4 : espaces insécables à l'intérieur des guillemets.
    expect(await page.title()).toBe('Modifier «\u00a0Avant modification\u00a0» – AllyTandem');
    expect(await pageRow(page, 1).getByLabel('Adresse').inputValue()).toBe(
      fixtureUrl('site/accueil.html'),
    );
    // Spec UI.2, §4 : rappel de l'état sous le titre, « Annuler » vers la vue d'ensemble.
    const main = page.getByRole('main');
    expect(await main.getByText('Brouillon : l’audit n’est pas encore lancé.').count()).toBe(1);
    expect(await main.getByRole('link', { name: 'Annuler' }).getAttribute('href')).toBe(
      `/audits/${id}`,
    );
    await page.getByLabel('Nom de l’audit').fill('Après modification');
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await page.waitForURL(`**/audits/${id}`);
    expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe('Après modification');
  });

  it('suppression : page de confirmation, puis retour à la liste sans le brouillon', async () => {
    const { page } = await open(base, '/audits');
    const id = await createDraft(page, 'À supprimer', [fixtureUrl('site/accueil.html')]);
    await page.getByRole('link', { name: 'Supprimer le brouillon' }).click();
    await page.waitForURL(`**/audits/${id}/supprimer`);
    // Spec UI.3, §5.2 : espaces insécables dans les guillemets et avant « ? ».
    expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe(
      'Supprimer le brouillon «\u00a0À supprimer\u00a0»\u00a0?',
    );
    expect(await page.title()).toBe(
      'Supprimer le brouillon «\u00a0À supprimer\u00a0»\u00a0? – AllyTandem',
    );
    const main = page.getByRole('main');
    expect(await main.textContent()).toContain(
      'Cette action est définitive : le brouillon et ses pages prévues seront supprimés.',
    );
    // Récapitulatif : nom, date, pages prévues (pas d'auditeur saisi).
    const terms = await main.locator('dt').allTextContents();
    expect(terms).toEqual(['Nom', 'Créé le', 'Pages prévues']);
    expect(await main.locator('dd').first().textContent()).toBe('À supprimer');
    expect(await main.textContent()).toContain(fixtureUrl('site/accueil.html'));
    expect(await main.getByRole('link', { name: 'Annuler' }).getAttribute('href')).toBe(
      `/audits/${id}`,
    );
    await page.getByRole('button', { name: 'Supprimer définitivement' }).click();
    // Spec UI.3, §5.3 : retour à la liste avec un message (jeton dans l'adresse).
    await page.waitForURL(`${base}/audits?message=*`);
    expect(await page.getByRole('link', { name: 'À supprimer' }).count()).toBe(0);
    expect(await page.getByRole('status').textContent()).toBe(
      'Brouillon «\u00a0À supprimer\u00a0» supprimé.',
    );
  });

  it('liste : colonne « État », brouillons avec leurs pages prévues', async () => {
    const { page } = await open(base, '/audits');
    expect(await page.getByRole('main').getByRole('link', { name: 'Nouvel audit' }).count()).toBe(
      1,
    );
    const rows = await rowsOf(page, 'Audits enregistrés');
    // Spec UI.1, §5.3 : quatre colonnes ; date, auditeur et pages sous le nom de l'audit.
    const draft = rows.find((row) => row[0]?.startsWith('Fixtures du site ') === true);
    expect(draft).toEqual([
      expect.stringMatching(
        /^Fixtures du site \d+ \S+ \d{4} à \d{2}:\d{2} · Camille · 2 pages prévues$/,
      ),
      'Brouillon',
      '—',
      // Étape 5.5 : colonne « Taux ».
      '—',
    ]);
  });
});

describe('lancement du moteur (spec 5.2, §5 et §6.3)', () => {
  it('lancement : en cours, avancement annoncé, puis à relire avec les propositions', async () => {
    const { page } = await open(base, '/audits');
    await page.getByRole('link', { name: 'Fixtures du site' }).click();
    await page.getByRole('button', { name: 'Lancer l’audit' }).click();
    await expect.poll(() => status(page)).toBe('En cours');
    const progress = page.getByRole('status');
    expect(await progress.count()).toBe(1);
    expect(await page.getByRole('link', { name: 'Actualiser l’avancement' }).count()).toBe(1);
    expect(await page.getByRole('button', { name: 'Arrêter l’audit' }).count()).toBe(1);
    // Mise à jour en direct (composant client) jusqu'à la fin.
    await expect
      .poll(() => progress.textContent(), { timeout: 150_000, interval: 1_000 })
      .toContain('Audit terminé : résultats disponibles.');
    await page.getByRole('link', { name: 'Afficher les résultats' }).click();
    await expect.poll(() => status(page)).toBe('À relire');
    // Spec UI.4, §5.2 : propositions en étiquettes et pages en cartes (tableaux avant).
    const proposals = await page
      .getByRole('region', { name: 'Propositions de l’outil', exact: true })
      .getByRole('listitem')
      .allTextContents();
    expect(
      proposals.reduce((sum, text) => sum + Number(/(\d+)\s*$/.exec(text)?.[1] ?? 'NaN'), 0),
    ).toBe(106);
    expect(await cardsOf(page, 'Pages de l’échantillon')).toHaveLength(2);
  }, 180_000);

  it('route d’avancement : JSON de l’état ; audit inconnu : 404', async () => {
    const { page } = await open(base, '/audits');
    await page.getByRole('link', { name: 'Fixtures du site' }).click();
    const id = new URL(page.url()).pathname.split('/').at(-1) ?? '';
    const response = await page.request.get(new URL(`/audits/${id}/avancement`, base).href);
    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toContain('no-store');
    expect(await response.json()).toMatchObject({
      status: 'review',
      statusLabel: 'À relire',
      finished: true,
    });
    const unknown = await page.request.get(
      new URL('/audits/7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d/avancement', base).href,
    );
    expect(unknown.status()).toBe(404);
  });

  it('arrêt : interrompu avec son message ; relance et modification proposées', async () => {
    const { page } = await open(base, '/audits');
    await createDraft(page, 'À arrêter', [
      fixtureUrl('site/accueil.html'),
      fixtureUrl('site/rubrique-1.html'),
      fixtureUrl('site/rubrique-2.html'),
    ]);
    await page.getByRole('button', { name: 'Lancer l’audit' }).click();
    await expect.poll(() => status(page)).toBe('En cours');
    await page.getByRole('button', { name: 'Arrêter l’audit' }).click();
    await expect
      .poll(
        async () => {
          await page.reload();
          return status(page);
        },
        { timeout: 30_000, interval: 1_000 },
      )
      .toBe('Interrompu');
    expect(await page.getByRole('main').textContent()).toContain(
      'Arrêté à la demande de l’auditeur.',
    );
    // Spec UI.4, §5.2 : encadré d'interruption sous l'en-tête.
    expect(
      await page
        .getByRole('main')
        .getByText(/^Audit interrompu\s: /)
        .textContent(),
    ).toBe(
      'Audit interrompu\u00a0: Arrêté à la demande de l’auditeur. Il sera relancé depuis le début.',
    );
    expect(await page.getByRole('button', { name: 'Relancer l’audit' }).count()).toBe(1);
    expect(await page.getByRole('link', { name: 'Modifier' }).count()).toBe(1);
    expect(await page.getByRole('link', { name: 'Supprimer le brouillon' }).count()).toBe(0);
  }, 60_000);
});

describe('base corrompue pendant la lecture d’un audit (spec 5.2, §6.4)', () => {
  // Spec UI.9, §3.3 : titre propre à un audit corrompu, lien vers la liste.
  it('écran « Audit illisible » qui cite le message, liste toujours lisible', async () => {
    const { page } = await open(web.corrupt, `/audits/${CORRUPT_ID}`);
    const main = page.getByRole('main');
    expect(await main.getByRole('heading', { name: 'Audit illisible' }).count()).toBe(1);
    expect(await main.textContent()).toContain('version du RGAA inconnue : 9.9.');
    await main.getByRole('link', { name: 'Liste des audits' }).click();
    await page.getByRole('table', { name: 'Audits enregistrés' }).waitFor();
  });
});

describe('accessibilité des nouveaux écrans, vue par l’outil (spec 5.2, §10)', () => {
  it('formulaire vierge : aucun constat « certain »', async () => {
    expect(await certainFindingsOf('nouvel audit', base, '/audits/nouveau')).toEqual([]);
  });

  it('brouillon, modification, confirmation de suppression, interrompu : aucun constat « certain »', async () => {
    const { page } = await open(base, '/audits');
    const draft = await createDraft(page, 'Écrans du brouillon', [fixtureUrl('site/accueil.html')]);
    for (const [name, path] of [
      ['brouillon', `/audits/${draft}`],
      ['modifier', `/audits/${draft}/modifier`],
      ['supprimer', `/audits/${draft}/supprimer`],
    ] as const) {
      expect(await certainFindingsOf(name, base, path)).toEqual([]);
    }
    await page.goto(new URL('/audits', base).href);
    await page.getByRole('link', { name: 'À arrêter' }).click();
    const interrupted = new URL(page.url()).pathname;
    expect(await certainFindingsOf('interrompu', base, interrupted)).toEqual([]);
  }, 180_000);
});
