import { describe, expect, inject, it } from 'vitest';
import { certainFindingsOf, open, rowsOf, type Page } from './app-helpers.ts';
import { FINISH_ID, REPORT_ID, REVIEW_ID } from './web-fixtures.ts';

// Fin d'audit, taux et rapport (spec 5.5, §5) : instance `review`. Audit `FINISH_ID` entièrement
// décidé, « à relire » (terminé puis repris par les tests) ; audit `REPORT_ID` terminé le 14 décembre
// 2026 à 18:00 ; audit `REVIEW_ID` où il reste des critères à décider (modifié par d'autres tests).

const web = inject('web');
const base = web.review;
const overview = (id: string) => `/audits/${id}`;
const report = (id: string) => `/audits/${id}/rapport`;

// Spec UI.4, §5.2 : la section « Fin d'audit » est remplacée par l'en-tête (actions) et les cartes
// « Avancement » et « Résultat ».
const progressCard = (page: Page) => page.getByRole('region', { name: 'Avancement', exact: true });
const resultCard = (page: Page) => page.getByRole('region', { name: 'Résultat', exact: true });
const reportLink = (page: Page) =>
  page.getByRole('main').getByRole('link', { name: 'Consulter le rapport' });
const finishButton = (page: Page) => page.getByRole('button', { name: 'Terminer l’audit' });
const reopenButton = (page: Page) => page.getByRole('button', { name: 'Reprendre la relecture' });
const auditStatus = (page: Page) => page.getByTestId('audit-status').textContent();
/** Texte de la zone principale, espaces (insécables compris) ramenés à une espace simple. */
const mainText = async (page: Page) =>
  ((await page.getByRole('main').textContent()) ?? '').replace(/\s+/g, ' ');

/** Déplie toutes les thématiques du rapport (spec UI.8, §3.5) : un tableau replié n'a pas de rôle. */
const openAll = (page: Page) =>
  page.evaluate(() => {
    document.querySelectorAll('details').forEach((details) => {
      details.open = true;
    });
  });

/** Envoi direct d'un formulaire de fin d'audit (sans passer par le bouton). */
const post = (path: string, origin = base) =>
  fetch(new URL(path, base), {
    method: 'POST',
    headers: { origin, 'content-type': 'application/x-www-form-urlencoded' },
    body: '',
    redirect: 'manual',
  });

describe('fin d’audit sur la vue d’ensemble (spec 5.5, §5.1 ; UI.4, §5.2)', () => {
  it('il reste des critères à décider : phrase, pas de bouton, lien vers le rapport', async () => {
    const { page } = await open(base, overview(REVIEW_ID));
    expect(await progressCard(page).textContent()).toMatch(
      /Il reste \d+ critères? à décider sur 212\./,
    );
    expect(await finishButton(page).count()).toBe(0);
    expect(await reopenButton(page).count()).toBe(0);
    expect(await resultCard(page).count()).toBe(0);
    // Spec UI.4, §5.1 : le lien vers le rapport n'apparaît qu'après une décision ; cet audit est
    // modifié par d'autres fichiers de tests, son adresse est vérifiée sur l'audit terminé.
    const text = (await progressCard(page).textContent()) ?? '';
    const decided = Number(/(\d+) critères? décidés? sur/.exec(text)?.[1] ?? 'NaN');
    expect(await reportLink(page).count()).toBe(decided > 0 ? 1 : 0);
  });

  it('envoi forcé de « Terminer » : refusé, message sur la vue d’ensemble, audit toujours à relire', async () => {
    const response = await post(`${overview(REVIEW_ID)}/terminer`);
    expect(response.status).toBe(303);
    const location = response.headers.get('location') ?? '';
    expect(location).toContain(`${overview(REVIEW_ID)}?message=`);
    const { page } = await open(base, location);
    expect(await mainText(page)).toMatch(/Action impossible : Il reste \d+ critères? à décider\./);
    expect(await auditStatus(page)).toBe('À relire');
  });

  it('tout décidé, sans JavaScript : « Terminer l’audit », taux et niveau, lecture seule, puis reprise', async () => {
    const { page } = await open(base, overview(FINISH_ID), { javaScript: false });
    expect(await progressCard(page).textContent()).toContain('Tous les critères sont décidés.');
    expect(await finishButton(page).getAttribute('data-variant')).toBe('primary');
    await finishButton(page).click();
    await page.waitForURL(`**${overview(FINISH_ID)}`);
    expect(await auditStatus(page)).toBe('Terminé');
    const section = (await resultCard(page).textContent())?.replace(/\s+/g, ' ') ?? '';
    expect(section).toMatch(/Terminé le \d+ décembre 2026 à \d{2}:\d{2}/);
    expect(section).toContain('86,7 % des critères du RGAA version 4.1.2 sont respectés.');
    expect(section).toContain('Conformité partielle');
    expect(await finishButton(page).count()).toBe(0);

    // Grille en lecture seule.
    const criterion = (await open(base, `${overview(FINISH_ID)}/pages/page-1/criteres/1.1`)).page;
    expect(await criterion.getByRole('button', { name: 'Enregistrer' }).count()).toBe(0);
    expect(await mainText(criterion)).toContain('la saisie est en lecture seule');

    // Reprise de la relecture.
    await reopenButton(page).click();
    await page.waitForURL(`**${overview(FINISH_ID)}`);
    expect(await auditStatus(page)).toBe('À relire');
    expect(await finishButton(page).count()).toBe(1);
    expect(await resultCard(page).count()).toBe(0);
    expect(await mainText(page)).not.toContain('86,7');
  });

  it('envoi depuis une autre origine : 403, état inchangé', async () => {
    expect((await post(`${overview(FINISH_ID)}/terminer`, 'https://ailleurs.exemple')).status).toBe(
      403,
    );
    expect(
      (await post(`${overview(REPORT_ID)}/reprendre`, 'https://ailleurs.exemple')).status,
    ).toBe(403);
    expect(await auditStatus((await open(base, overview(REPORT_ID))).page)).toBe('Terminé');
  });

  it('audit inconnu : retour à sa vue (404)', async () => {
    const unknown = '00000000-0000-4000-8000-00000000ffff';
    const response = await post(`${overview(unknown)}/terminer`);
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(overview(unknown));
  });
});

describe('liste des audits : colonne « Taux » (spec 5.5, §5.3)', () => {
  it('taux d’un audit terminé, « — » pour les autres', async () => {
    const { page } = await open(base, '/audits');
    const rows = await rowsOf(page, 'Audits enregistrés');
    // Spec UI.1, §5.3 : « Taux » est la quatrième colonne, le niveau s'affiche sous le taux.
    const rateOf = (name: string) =>
      rows.find((row) => row[0]?.startsWith(`${name} `) === true)?.[3];
    expect(rateOf('Maison des associations')).toBe('86,7 % Conformité partielle');
    expect(rateOf('Médiathèque des Tilleuls')).toBe('—');
    // Terminé sans que tout soit décidé (base modifiée à la main) : pas de taux.
    expect(rateOf('Office de tourisme')).toBe('—');
  });
});

describe('rapport d’audit : /audits/<id>/rapport (spec 5.5, §5.2)', () => {
  it('titre, fil d’Ariane, en-tête, synthèse', async () => {
    const { page, status } = await open(base, report(REPORT_ID));
    expect(status).toBe(200);
    expect(await page.title()).toBe('Rapport d’audit : Maison des associations – AllyTandem');
    expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe(
      'Rapport d’audit : Maison des associations',
    );
    const crumbs = page.getByRole('navigation', { name: 'Fil d’Ariane' });
    expect(
      await crumbs.getByRole('link', { name: 'Maison des associations' }).getAttribute('href'),
    ).toBe(overview(REPORT_ID));
    const text = await mainText(page);
    for (const expected of [
      'Camille',
      '14 décembre 2026 à 18:00',
      'RGAA 4.1.2',
      'Audit réalisé avec l’aide d’AllyTandem 0.0.0 : propositions de l’outil relues et décidées par l’auditeur.',
      '86,7 % des critères du RGAA version 4.1.2 sont respectés.',
      'Conformité partielle',
      'Taux moyen de conformité des pages : 92,8 %',
      'Échantillon incomplet : 1 page n’a pas pu être auditée (Page 2 · Absente). Elle n’entre pas dans le taux.',
    ]) {
      expect(text).toContain(expected);
    }
    expect(
      await page
        .getByRole('heading', { level: 2 })
        .evaluateAll((headings) => headings.map((h) => h.textContent)),
    ).toEqual([
      'Synthèse',
      'Sommaire',
      'Échantillon',
      // Spec UI.8, §3.3 : ce qui est à corriger passe avant les 106 critères.
      'Non-conformités par page',
      'Résultats par critère',
      // Spec 5.7, §6.1.
      'Exports',
    ]);
  });

  it('échantillon : pages, types, adresses, taux de chaque page', async () => {
    const { page } = await open(base, report(REPORT_ID));
    expect(await rowsOf(page, 'Pages de l’échantillon')).toEqual([
      ['Page 1 · Accueil', 'Accueil', 'https://exemple.fr/', '89,7 %'],
      ['Page 2 · Absente', '', 'https://exemple.fr/absente', 'Non auditée'],
      ['Page 3', 'Contact', 'https://exemple.fr/contact?x=1', '95,9 %'],
    ]);
  });

  it('résultats par critère : un tableau par thématique, statut et pages non conformes', async () => {
    const { page } = await open(base, report(REPORT_ID));
    await openAll(page);
    const images = await rowsOf(page, 'Résultats de la thématique 1 : Images');
    expect(images[0]).toEqual([
      '1.1',
      expect.stringContaining('alternative textuelle'),
      'Non conforme',
      'Page 1, Page 3',
    ]);
    expect(images[3]?.slice(2)).toEqual(['Conforme', '']);
    const tables = await rowsOf(page, 'Résultats de la thématique 5 : Tableaux');
    expect(tables.map((row) => row[2])).toEqual(Array(8).fill('Non applicable'));
    expect(await page.getByRole('table', { name: /^Résultats de la thématique/ }).count()).toBe(13);
  });

  it('non-conformités par page : détail, commentaire, image de l’auditeur, lien vers la saisie', async () => {
    const { page } = await open(base, report(REPORT_ID));
    const section = page.getByRole('region', { name: 'Non-conformités par page' });
    const text = ((await section.textContent()) ?? '').replace(/\s+/g, ' ');
    for (const expected of [
      'Logo sans alternative textuelle.',
      'Ajouter alt="Maison des associations".',
      'Bloquant',
      'Facile à corriger',
      'Bandeau décoratif annoncé.',
      'Logo du bandeau et bandeau décoratif.',
      // Spec UI.8, §3.4 : les critères sans détail sont regroupés en une liste par page.
      'Sans description : 1.2, 1.3, 3.1, 3.2, 3.3, 6.1, 6.2, 8.1, 8.2',
    ]) {
      expect(text).toContain(expected);
    }
    expect(text).not.toContain('Aucune non-conformité décrite.');
    const image = section.getByRole('link', { name: 'Logo du bandeau, sans alternative.' });
    expect(await image.getByRole('img').count()).toBe(1);
    expect(await image.getAttribute('href')).toMatch(
      new RegExp(`^/audits/${REPORT_ID}/images/\\d+$`),
    );
    expect(
      await section
        .getByRole('link', { name: 'Voir la saisie du critère 1.1 sur la page 1' })
        .getAttribute('href'),
    ).toBe(`${overview(REPORT_ID)}/pages/page-1/criteres/1.1`);
  });

  it('audit non terminé : ni taux ni niveau, critères restants, « Non testé »', async () => {
    const { page, status } = await open(base, report(REVIEW_ID));
    expect(status).toBe(200);
    const text = await mainText(page);
    expect(text).toMatch(
      /Relecture en cours : le taux de conformité sera calculé quand chaque critère aura un statut\. Il reste \d+ critères? à décider\./,
    );
    expect(text).not.toContain('sont respectés');
    expect(text).not.toContain('Conformité partielle');
    await openAll(page);
    const rows = await rowsOf(page, 'Résultats de la thématique 13 : Consultation');
    expect(rows.at(-1)?.[2]).toBe('Non testé');
  });

  it('vue d’ensemble : lien « Consulter le rapport » ; audit inconnu : 404', async () => {
    const { page } = await open(base, overview(REPORT_ID));
    expect(await reportLink(page).getAttribute('href')).toBe(report(REPORT_ID));
    // Spec UI.4, §5.1 : audit terminé, le rapport est l'action principale.
    expect(await reportLink(page).getAttribute('data-variant')).toBe('primary');
    expect(await resultCard(page).getByText('86,7 %', { exact: true }).count()).toBe(1);
    expect((await open(base, report('00000000-0000-4000-8000-00000000ffff'))).status).toBe(404);
  });
});

describe('présentation du rapport (spec UI.8)', () => {
  const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
  const textOf = async (page: Page, name: string) =>
    (await card(page, name).innerText()).replace(/\s+/g, ' ').trim();

  it('audit terminé : en-tête, taux en grand, critères et non-conformités décomptés', async () => {
    const { page } = await open(base, report(REPORT_ID));
    const text = await mainText(page);
    expect(text).toContain('Terminé Camille · RGAA 4.1.2 · terminé le 14 décembre 2026 à 18:00');
    expect(
      await page
        .getByRole('main')
        .getByRole('link', { name: 'Retour à l’audit' })
        .getAttribute('href'),
    ).toBe(overview(REPORT_ID));
    expect(await card(page, 'Conformité').getByText('86,7 %', { exact: true }).count()).toBe(1);
    expect(await textOf(page, 'Critères')).toBe(
      'Critères Non conforme 13 Conforme 85 Non applicable 8',
    );
    expect(await textOf(page, 'Non-conformités')).toBe(
      'Non-conformités 2 Bloquant 1 Impact non précisé 1 1 facile à corriger',
    );
  });

  it('audit à relire : pas de carte « Conformité », critères non testés comptés', async () => {
    const { page } = await open(base, report(REVIEW_ID));
    expect(await card(page, 'Conformité').count()).toBe(0);
    expect(await textOf(page, 'Critères')).toMatch(/Non testé \d+/);
  });

  it('sommaire : chaque lien mène à une cible de la page, nombre de critères par page', async () => {
    const { page } = await open(base, report(REPORT_ID));
    const links = await page
      .getByRole('navigation', { name: 'Sommaire' })
      .getByRole('link')
      .evaluateAll((items) =>
        items.map((item) => ({
          text: item.textContent,
          found: document.getElementById((item.getAttribute('href') ?? '').slice(1)) !== null,
        })),
      );
    expect(links).toEqual(
      [
        'Échantillon',
        'Non-conformités par page',
        'Page 1 · Accueil (10 critères non conformes)',
        'Page 3 (4 critères non conformes)',
        'Résultats par critère',
        // Spec 5.7, §6.1.
        'Exports',
      ].map((text) => ({ text, found: true })),
    );
  });

  it('thématiques : dépliées seulement avec un critère non conforme, sans JavaScript', async () => {
    const { page } = await open(base, report(REPORT_ID), { javaScript: false });
    const opened = await page
      .getByRole('region', { name: 'Résultats par critère' })
      .locator('details')
      .evaluateAll((items) => items.filter((d) => d.hasAttribute('open')).map((d) => d.id));
    expect(opened).toEqual([1, 3, 6, 8, 10, 11, 12].map((n) => `thematique-${n}`));
    await page.getByRole('heading', { name: '5. Tableaux' }).click();
    expect(await page.getByRole('table', { name: /thématique 5 / }).isVisible()).toBe(true);
  });

  it('statuts en étiquettes, impact et facilité aussi', async () => {
    const { page } = await open(base, report(REPORT_ID));
    const table = page.getByRole('table', { name: /thématique 1 : Images/ });
    expect(
      await table.getByText('Non conforme', { exact: true }).first().getAttribute('data-tone'),
    ).toBe('danger');
    const section = page.getByRole('region', { name: 'Non-conformités par page' });
    expect(await section.getByText('Bloquant', { exact: true }).getAttribute('data-tone')).toBe(
      'danger',
    );
  });

  it.each([320, 641, 768, 1024, 1025, 1280])(
    'rien ne déborde à %i px, tout déplié',
    async (width) => {
      const { page } = await open(base, report(REPORT_ID));
      await page.setViewportSize({ width, height: 800 });
      await openAll(page);
      expect(
        await page.evaluate(() => ({
          page: Math.max(
            0,
            document.documentElement.scrollWidth - document.documentElement.clientWidth - 1,
          ),
          cells: [...document.querySelectorAll('main td, main tbody th')].filter(
            (cell) => cell.scrollWidth > cell.clientWidth + 1,
          ).length,
        })),
      ).toEqual({ page: 0, cells: 0 });
    },
  );

  it('lignes empilées à 320 px : aucun nom de colonne ne chevauche sa valeur, cellules vides masquées', async () => {
    const { page } = await open(base, report(REPORT_ID));
    await page.setViewportSize({ width: 320, height: 800 });
    await openAll(page);
    const cells = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('main td[data-label]')].map((cell) => ({
        empty: cell.textContent === '',
        shown: cell.checkVisibility(),
        // Largeur du nom de la colonne, et place qui lui est réservée.
        excess:
          Number.parseFloat(getComputedStyle(cell, '::before').width) -
          Number.parseFloat(getComputedStyle(cell).paddingInlineStart),
      })),
    );
    expect(cells.filter((cell) => cell.empty === cell.shown)).toEqual([]);
    expect(cells.filter((cell) => cell.shown && cell.excess > 0)).toEqual([]);
  });

  it('impression : navigation, boutons et liens de saisie masqués, thématiques toutes lisibles', async () => {
    const { page } = await open(base, report(REPORT_ID));
    const shown = () =>
      page.evaluate(() => {
        const visible = (selector: string) =>
          [...document.querySelectorAll(selector)].filter((el) => el.checkVisibility()).length;
        return {
          navigation: visible('nav'),
          buttons: visible('a[data-variant], button'),
          reviewLinks: [...document.querySelectorAll('main a')].filter(
            (a) => a.textContent.startsWith('Voir la saisie') && a.checkVisibility(),
          ).length,
          tables: visible('main table'),
        };
      });
    // « Déclaration d’accessibilité » (5.6), « Retour à l’audit » la grille et le rapport à télécharger (5.7) ;
    // interrupteur du thème, dans l'en-tête (UI.11, §13).
    expect(await shown()).toEqual({ navigation: 3, buttons: 5, reviewLinks: 1, tables: 8 });
    await page.emulateMedia({ media: 'print' });
    expect(await shown()).toEqual({ navigation: 0, buttons: 0, reviewLinks: 0, tables: 14 });
  });
});

describe('écrans de la fin d’audit passés au moteur de l’outil (spec 5.5, §8)', () => {
  it.each([
    ['rapport d’un audit terminé', report(REPORT_ID)],
    ['rapport d’un audit à relire', report(REVIEW_ID)],
    ['vue d’ensemble d’un audit terminé', overview(REPORT_ID)],
  ])(
    '%s : aucun constat certain',
    async (name, path) => {
      expect(await certainFindingsOf(name, base, path)).toEqual([]);
    },
    180_000,
  );
});
