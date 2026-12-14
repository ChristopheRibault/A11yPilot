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
    const { page } = await open(base, '/');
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
    expect(await page.title()).toBe('Rapport d’audit : Maison des associations – A11Y Auditor');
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
      'Audit réalisé avec l’aide de A11Y Auditor 0.0.0 : propositions de l’outil relues et décidées par l’auditeur.',
      '86,7 % des critères du RGAA version 4.1.2 sont respectés.',
      'Conformité partielle',
      'Taux moyen de conformité des pages : 92,8 %',
      'Échantillon incomplet : 1 page n’a pas pu être auditée (page-2). Elle n’entre pas dans le taux.',
    ]) {
      expect(text).toContain(expected);
    }
    expect(
      await page
        .getByRole('heading', { level: 2 })
        .evaluateAll((headings) => headings.map((h) => h.textContent)),
    ).toEqual(['Synthèse', 'Échantillon', 'Résultats par critère', 'Non-conformités par page']);
  });

  it('échantillon : pages, types, adresses, taux de chaque page', async () => {
    const { page } = await open(base, report(REPORT_ID));
    expect(await rowsOf(page, 'Pages de l’échantillon')).toEqual([
      ['page-1', 'Accueil', 'Accueil', 'https://exemple.fr/', '89,7 %'],
      ['page-2', 'Absente', '', 'https://exemple.fr/absente', 'Non auditée'],
      [
        'page-3',
        'https://exemple.fr/contact?x=1',
        'Contact',
        'https://exemple.fr/contact?x=1',
        '95,9 %',
      ],
    ]);
  });

  it('résultats par critère : un tableau par thématique, statut et pages non conformes', async () => {
    const { page } = await open(base, report(REPORT_ID));
    const images = await rowsOf(page, 'Résultats de la thématique 1 : Images');
    expect(images[0]).toEqual([
      '1.1',
      expect.stringContaining('alternative textuelle'),
      'Non conforme',
      'page-1, page-3',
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
      // 1.2 non conforme sans non-conformité décrite.
      'Aucune non-conformité décrite.',
    ]) {
      expect(text).toContain(expected);
    }
    const image = section.getByRole('link', { name: 'Logo du bandeau, sans alternative.' });
    expect(await image.getAttribute('href')).toMatch(
      new RegExp(`^/audits/${REPORT_ID}/images/\\d+$`),
    );
    expect(
      await section
        .getByRole('link', { name: 'Saisie du critère 1.1 sur la page page-1' })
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
