import { join } from 'node:path';
import { loadRgaaReferential } from '@allytandem/core';
import { createMemoryArtifactStore, openSqliteAuditRepository } from '@allytandem/core/store';
import { reportInfoFixture, sampleAuditFixture } from '@allytandem/core/testing/unit';
import { describe, expect, inject, it } from 'vitest';
import {
  REMINDER,
  axeViolationsOf,
  cardHeadingsOf,
  cardsOf,
  certainFindingsOf,
  open,
  rowsOf,
} from './app-helpers.ts';
import { AUDIT_ID, OTHER_ID } from './web-fixtures.ts';

const web = inject('web');
const referential = loadRgaaReferential('4.1.2');

describe('mise en page commune (spec 5.1, §6)', () => {
  it('icône d’onglet : déclarée et servie (spec UI.0, §9)', async () => {
    const { page } = await open(web.full, '/');
    const href = await page.locator('head link[rel="icon"]').getAttribute('href');
    const response = await page.request.get(new URL(href ?? '', web.full).href);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('image/png');
  });

  it('langue, rappel, en-tête, pied de page, zone principale, lien d’évitement en premier', async () => {
    const { page } = await open(web.full, '/audits');
    expect(await page.locator('html').getAttribute('lang')).toBe('fr');
    await expect.poll(() => page.getByText(REMINDER).count()).toBe(1);
    expect(
      await page.getByRole('banner').getByRole('link', { name: 'AllyTandem' }).getAttribute('href'),
    ).toBe('/');
    const logo = page.getByRole('banner').getByRole('img', { name: 'AllyTandem' });
    expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    expect(await page.getByRole('contentinfo').count()).toBe(1);
    expect(await page.locator('main#contenu').count()).toBe(1);
    await page.keyboard.press('Tab');
    const focused = page.locator(':focus');
    expect(await focused.textContent()).toBe('Aller au contenu');
    expect(await focused.getAttribute('href')).toBe('#contenu');
  });
});

describe('liste des audits : /audits (spec 5.1, §6.1 ; adresse : spec UI.10, §3)', () => {
  it('titre, tableau du plus récent au plus ancien, avancement après décisions', async () => {
    const { page, status } = await open(web.full, '/audits');
    expect(status).toBe(200);
    expect(await page.title()).toBe('Audits – AllyTandem');
    expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe('Audits');
    const rows = await rowsOf(page, 'Audits enregistrés');
    // Spec UI.1, §5.3 : quatre colonnes (Audit avec date et pages dessous, État, Avancement, Taux).
    expect(rows).toEqual([
      [
        'Audit du 11 décembre 2026 11 décembre 2026 à 10:30 · 3 pages, 1 non auditable',
        'À relire',
        '0 / 212 critères',
        // Étape 5.5 : colonne « Taux », remplie pour un audit terminé seulement.
        '—',
      ],
      [
        'Essai 10 décembre 2026 à 13:00 · 3 pages, 1 non auditable',
        'À relire',
        '2 / 212 critères',
        '—',
      ],
    ]);
  });

  it('en-tête : bouton « Nouvel audit » sur la ligne du titre, phrase de résumé (spec UI.1, §5.3)', async () => {
    const { page } = await open(web.full, '/audits');
    const main = page.getByRole('main');
    const title = await main.getByRole('heading', { level: 1 }).boundingBox();
    const button = await main.getByRole('link', { name: 'Nouvel audit' }).boundingBox();
    if (title === null || button === null) throw new Error('titre ou bouton invisible');
    expect(button.x).toBeGreaterThan(title.x + title.width);
    expect(button.y).toBeLessThan(title.y + title.height);
    expect(await main.getByText(/^2 audits\s:\s2 à relire\.$/).count()).toBe(1);
  });

  it('nom de l’audit : lien vers sa vue d’ensemble', async () => {
    const { page } = await open(web.full, '/audits');
    await page.getByRole('link', { name: 'Essai' }).click();
    await page.waitForURL(`**/audits/${AUDIT_ID}`);
    expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe('Essai');
  });
});

describe('vue d’ensemble d’un audit : /audits/<id> (spec 5.1, §6.2)', () => {
  it('titre, fil d’Ariane, informations, avancement', async () => {
    const { page, status } = await open(web.full, `/audits/${AUDIT_ID}`);
    expect(status).toBe(200);
    expect(await page.title()).toBe('Essai – AllyTandem');
    const crumbs = page.getByRole('navigation', { name: 'Fil d’Ariane' });
    expect(await crumbs.getByRole('link', { name: 'Audits' }).getAttribute('href')).toBe('/audits');
    expect(await crumbs.locator('[aria-current="page"]').textContent()).toBe('Essai');
    const main = page.getByRole('main');
    for (const text of [
      '10 décembre 2026 à 13:00',
      'RGAA 4.1.2',
      '@allytandem/core 0.0.0',
      'fake mini, 0,0123 $ dépensés sur 1 $',
      'Avertissement de l’échantillon',
      '2 critères décidés sur 212',
    ]) {
      expect(await main.getByText(text, { exact: false }).count(), text).toBeGreaterThan(0);
    }
  });

  // Spec UI.4, §5.2 : étiquettes en ligne, statuts à zéro omis (tableau des cinq statuts avant).
  it('propositions de l’outil : statuts présents en toutes lettres avec leur nombre, total 106', async () => {
    const { page } = await open(web.full, `/audits/${AUDIT_ID}`);
    const tags = await page
      .getByRole('region', { name: 'Propositions de l’outil', exact: true })
      .getByRole('listitem')
      .allTextContents();
    const parsed = tags.map((text) => /^(.+?)\s+(\d+)$/.exec(text.trim())?.slice(1) ?? []);
    expect(parsed.map(([label]) => label)).toEqual(['Non conforme', 'À vérifier', 'Non évalué']);
    expect(parsed.reduce((sum, [, count]) => sum + Number(count), 0)).toBe(106);
  });

  // Spec UI.4, §5.2 : une carte par page (tableau à six colonnes avant).
  it('pages : une carte par page, titre, type, adresse en texte, raison d’échec', async () => {
    const { page } = await open(web.full, `/audits/${AUDIT_ID}`);
    expect(await cardHeadingsOf(page, 'Pages de l’échantillon')).toEqual([
      'Page 1 · Accueil',
      'Page 2 · Absente',
      'Page 3',
    ]);
    const cards = await cardsOf(page, 'Pages de l’échantillon');
    expect(cards).toHaveLength(3);
    expect(cards[0]).toContain('https://exemple.fr/');
    expect(cards[0]).toContain('Accueil');
    // Fixture : le 1.1 de la page 1 est décidé.
    expect(cards[0]).toContain('1 critère décidé sur 106');
    expect(cards[1]).toContain('https://exemple.fr/absente');
    expect(cards[1]).toContain('Non auditable : Réponse HTTP 404.');
    expect(cards[1]).not.toContain('Relire la page');
    expect(cards[2]).toContain('https://exemple.fr/contact?x=1');
    expect(cards[2]).toContain('Contact');
    expect(await page.getByRole('main').locator('a[href^="https://exemple.fr"]').count()).toBe(0);
  });

  it('en-tête : étiquette d’état, ligne date et référentiel, rapport proposé (spec UI.4, §5.1)', async () => {
    const { page } = await open(web.full, `/audits/${AUDIT_ID}`);
    const main = page.getByRole('main');
    expect(await page.getByTestId('audit-status').textContent()).toBe('À relire');
    expect(
      await page.getByTestId('audit-status').locator('[data-tone]').getAttribute('data-tone'),
    ).toBe('pending');
    expect(await main.getByText('10 décembre 2026 à 13:00 · RGAA 4.1.2').count()).toBe(1);
    // Deux critères décidés : rapport proposé, en secondaire, sur la ligne du titre.
    const title = await main.getByRole('heading', { level: 1 }).boundingBox();
    const report = main.getByRole('link', { name: 'Consulter le rapport' });
    expect(await report.getAttribute('data-variant')).toBe('secondary');
    const box = await report.boundingBox();
    if (title === null || box === null) throw new Error('titre ou lien invisible');
    expect(box.y).toBeLessThan(title.y + title.height);
    // Section « Fin d'audit » retirée : son contenu passe dans l'en-tête et les cartes.
    expect(await main.getByRole('heading', { name: 'Fin d’audit' }).count()).toBe(0);
  });

  it('cartes de synthèse : avancement avec les critères restants ; avertissements en encadré (spec UI.4, §5.2)', async () => {
    const { page } = await open(web.full, `/audits/${AUDIT_ID}`);
    const progress = page.getByRole('region', { name: 'Avancement', exact: true });
    expect(await progress.textContent()).toContain('2 critères décidés sur 212');
    expect(await progress.textContent()).toContain('Il reste 210 critères à décider sur 212.');
    expect(await page.getByRole('region', { name: 'Résultat' }).count()).toBe(0);
    expect(
      await page
        .getByRole('heading', { name: 'Avertissements de l’échantillon (1)', level: 2 })
        .count(),
    ).toBe(1);
  });

  it('détails techniques repliés : moteur, IA, dernier lancement (spec UI.4, §5.2)', async () => {
    const { page } = await open(web.full, `/audits/${AUDIT_ID}`);
    const details = page.getByRole('main').locator('details');
    expect(await details.count()).toBe(1);
    expect(await details.getAttribute('open')).toBeNull();
    expect(await details.locator('summary').textContent()).toBe('Détails techniques');
    expect(await details.textContent()).toContain('@allytandem/core 0.0.0');
    expect(await details.textContent()).toContain('fake mini, 0,0123 $ dépensés sur 1 $');
  });

  it('audit sans décision : rapport non proposé', async () => {
    const { page } = await open(web.full, `/audits/${OTHER_ID}`);
    expect(
      await page.getByRole('main').getByRole('link', { name: 'Consulter le rapport' }).count(),
    ).toBe(0);
  });

  it('fil d’Ariane : retour à la liste', async () => {
    const { page } = await open(web.full, `/audits/${AUDIT_ID}`);
    await page
      .getByRole('navigation', { name: 'Fil d’Ariane' })
      .getByRole('link', { name: 'Audits' })
      .click();
    await page.waitForURL(`${web.full}/audits`);
    expect(await page.title()).toBe('Audits – AllyTandem');
  });

  it('audit sans nom : « Audit du <date> »', async () => {
    const { page } = await open(web.full, `/audits/${OTHER_ID}`);
    expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe(
      'Audit du 11 décembre 2026',
    );
  });
});

describe('erreurs (spec 5.1, §6.3)', () => {
  it('audit inconnu : 404 « Audit introuvable », lien vers la liste', async () => {
    const { page, status } = await open(web.full, '/audits/inconnu');
    expect(status).toBe(404);
    expect(await page.title()).toBe('Audit introuvable – AllyTandem');
    expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe('Audit introuvable');
    expect(
      await page
        .getByRole('main')
        .getByRole('link', { name: 'Liste des audits' })
        .getAttribute('href'),
    ).toBe('/audits');
  });

  it('adresse inconnue : 404 « Page introuvable » dans la mise en page de l’application', async () => {
    const { page, status } = await open(web.full, '/nulle-part');
    expect(status).toBe(404);
    expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe('Page introuvable');
    // Spec UI.10, §3 : adresse inconnue, retour à l'accueil.
    const home = page.getByRole('main').getByRole('link', { name: 'Accueil', exact: true });
    expect(await home.getAttribute('href')).toBe('/');
    expect(await page.getByText(REMINDER).count()).toBe(1);
  });
});

describe('états des données (spec 5.1, §5)', () => {
  it('dossier sans base : « Aucun audit enregistré » et exemple de commande', async () => {
    const { page, status } = await open(web.noDatabase, '/audits');
    expect(status).toBe(200);
    const main = page.getByRole('main');
    expect(await main.getByRole('heading', { name: 'Aucun audit enregistré' }).count()).toBe(1);
    expect(await main.textContent()).toMatch(/pnpm a11y-audit .*--data/);
    // Spec UI.1, §5.3 : bouton principal « Créer un audit ».
    const create = main.getByRole('link', { name: 'Créer un audit' });
    expect(await create.getAttribute('href')).toBe('/audits/nouveau');
    expect(await create.getAttribute('data-variant')).toBe('primary');
    expect(await main.getByRole('link', { name: 'Nouvel audit' }).count()).toBe(0);
  });

  it('sans A11Y_DATA_DIR : « Dossier de données non configuré »', async () => {
    const { page, status } = await open(web.notConfigured, '/audits');
    expect(status).toBe(200);
    const main = page.getByRole('main');
    expect(
      await main.getByRole('heading', { name: 'Dossier de données non configuré' }).count(),
    ).toBe(1);
    expect(await main.textContent()).toContain('A11Y_DATA_DIR');
  });

  it('audit enregistré pendant que l’application tourne : visible sans redémarrage', async () => {
    const repository = openSqliteAuditRepository(join(web.dataDir, 'audits.db'));
    try {
      await repository.saveAudit({
        id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
        name: 'Ajouté à chaud',
        audit: sampleAuditFixture(referential),
        info: reportInfoFixture(referential),
        artifacts: createMemoryArtifactStore(),
      });
    } finally {
      repository.close();
    }
    const { page } = await open(web.full, '/audits');
    expect(await page.getByRole('link', { name: 'Ajouté à chaud' }).count()).toBe(1);
  });
});

describe('accessibilité de l’application, vue par l’outil (spec 5.1, §9)', () => {
  const screens: [string, string, string][] = [
    // Spec UI.10, §7.
    ['accueil', web.full, '/'],
    ['liste', web.full, '/audits'],
    ['vue d’ensemble', web.full, `/audits/${AUDIT_ID}`],
    ['aucun audit', web.noDatabase, '/audits'],
    ['non configuré', web.notConfigured, '/audits'],
  ];

  it.each(screens)('%s : aucun constat « certain »', async (name, base, path) => {
    expect(await certainFindingsOf(name, base, path)).toEqual([]);
  });

  it('404 (non auditable par le collecteur) : aucune violation axe hors bonnes pratiques', async () => {
    const { page } = await open(web.full, '/audits/inconnu');
    expect(await axeViolationsOf(page)).toEqual([]);
  });
});
