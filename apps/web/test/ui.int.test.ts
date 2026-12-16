import { describe, expect, inject, it } from 'vitest';
import { open, useWideFont, type Page } from './app-helpers.ts';
import { REPORT_ID, REVIEW_ID } from './web-fixtures.ts';

// Socle visuel commun (spec UI.0) : navigation, boutons, champs, affichage à 320 px. Le rendu fin est
// vérifié à l'œil (captures) ; ces tests gardent ce qui ne doit pas régresser.

const web = inject('web');

/** Bleu de l'en-tête, couleur d'accent (spec UI.0, §5.1). */
const ACCENT = 'rgb(27, 42, 74)';
/** Rouge des boutons destructeurs et des champs en erreur. */
const DANGER = 'rgb(180, 35, 24)';

/**
 * Variante (`data-variant`) de chaque élément `button` visible de la page, par libellé. Le rôle
 * « button » ne suffit pas : un champ de fichier l'a aussi.
 */
async function buttonVariants(page: Page): Promise<Record<string, string | null>> {
  // Spec UI.2, §9.1 : les boutons à icône (variante `icon`) ont leur propre test.
  // Spec UI.11, §13 : l'interrupteur du thème, dans l'en-tête, a les siens.
  const buttons = page.locator(
    'button:not([aria-hidden="true"], [data-variant="icon"], [data-variant="switch"])',
  );
  const entries: [string, string | null][] = [];
  for (const button of await buttons.all()) {
    if (!(await button.isVisible())) continue;
    const name = ((await button.textContent()) ?? '').replace(/\s+/g, ' ').trim();
    entries.push([name, await button.getAttribute('data-variant')]);
  }
  return Object.fromEntries(entries);
}

const style = (page: Page, name: string, property: string) =>
  page
    .getByRole('button', { name, exact: true })
    .evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop), property);

describe('en-tête : navigation principale (spec UI.0, §5.3)', () => {
  it('liens « Audits » et « Nouvel audit », rappel « pré-audit » gardé', async () => {
    const { page } = await open(web.full, '/audits');
    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    expect(await nav.getByRole('link', { name: 'Audits' }).getAttribute('href')).toBe('/audits');
    expect(await nav.getByRole('link', { name: 'Nouvel audit' }).getAttribute('href')).toBe(
      '/audits/nouveau',
    );
    expect(await page.getByRole('banner').textContent()).toContain(
      'Pré-audit automatique : propositions à valider par un auditeur, pas un audit officiel.',
    );
  });
});

describe('boutons : une variante pour chacun (spec UI.0, §5.4)', () => {
  it('« Nouvel audit » : envoi principal, ajout de page secondaire ; principal bleu, 44 px au moins', async () => {
    const { page } = await open(web.creation, '/audits/nouveau');
    expect(await buttonVariants(page)).toEqual({
      'Ajouter une page': 'secondary',
      'Créer le brouillon': 'primary',
    });
    expect(await style(page, 'Créer le brouillon', 'background-color')).toBe(ACCENT);
    expect(await style(page, 'Créer le brouillon', 'color')).toBe('rgb(255, 255, 255)');
    const height = await page
      .getByRole('button', { name: 'Créer le brouillon' })
      .evaluate((el) => el.getBoundingClientRect().height);
    expect(height).toBeGreaterThanOrEqual(44);
  });

  it('grille : « Filtrer » secondaire', async () => {
    const { page } = await open(web.review, `/audits/${REVIEW_ID}/pages/page-1`);
    expect(await buttonVariants(page)).toEqual({ Filtrer: 'secondary' });
  });

  it('écran d’un critère : « Enregistrer » seul bouton principal (spec UI.6, §3.6, §3.7)', async () => {
    const { page } = await open(web.review, `/audits/${REVIEW_ID}/pages/page-1/criteres/1.1`);
    // Non-conformités et ajout d'image : masqués tant qu'ils ne servent pas.
    await page.getByRole('radio', { name: 'Non conforme', exact: true }).check();
    await page.getByText('Ajouter une image', { exact: true }).click();
    const variants = await buttonVariants(page);
    expect(Object.entries(variants).filter(([, variant]) => variant === 'primary')).toEqual([
      ['Enregistrer', 'primary'],
    ]);
    expect(variants['Ajouter l’image']).toBe('secondary');
    expect(variants['Enregistrer et passer au critère suivant']).toBe('secondary');
    expect(variants['Ajouter une non-conformité']).toBe('secondary');
    expect(Object.values(variants).every((variant) => variant !== null)).toBe(true);
  });

  it('vue d’ensemble d’un audit terminé : « Reprendre la relecture » secondaire', async () => {
    const { page } = await open(web.review, `/audits/${REPORT_ID}`);
    expect(await buttonVariants(page)).toEqual({ 'Reprendre la relecture': 'secondary' });
    expect(await style(page, 'Reprendre la relecture', 'background-color')).toBe(
      'rgb(255, 255, 255)',
    );
    expect(await style(page, 'Reprendre la relecture', 'color')).toBe(ACCENT);
  });
});

describe('liens d’action en forme de bouton (spec UI.0, §3.6)', () => {
  const variantOf = (page: Page, name: string) =>
    page
      .getByRole('main')
      .getByRole('link', { name, exact: true })
      .first()
      .getAttribute('data-variant');

  it('liste : « Nouvel audit » principal', async () => {
    const { page } = await open(web.full, '/audits');
    expect(await variantOf(page, 'Nouvel audit')).toBe('primary');
  });

  // Spec UI.4, §5.1 : sur un audit terminé, « Consulter le rapport » devient l'action principale.
  it('vue d’ensemble d’un audit terminé : « Consulter le rapport » principal, « Relire la page » secondaire', async () => {
    const { page } = await open(web.review, `/audits/${REPORT_ID}`);
    expect(await variantOf(page, 'Consulter le rapport')).toBe('primary');
    expect(
      await page.getByRole('link', { name: 'Relire la page' }).first().getAttribute('data-variant'),
    ).toBe('secondary');
  });

  it('vue d’ensemble à relire : « Relire la page » principal tant qu’il reste des critères (spec UI.4, §5.2)', async () => {
    const { page } = await open(web.review, `/audits/${REVIEW_ID}`);
    expect(
      await page.getByRole('link', { name: 'Relire la page' }).first().getAttribute('data-variant'),
    ).toBe('primary');
  });

  it('écran d’un critère : navigation entre critères secondaire', async () => {
    const { page } = await open(web.review, `/audits/${REVIEW_ID}/pages/page-1/criteres/1.1`);
    expect(await variantOf(page, 'Retour à la grille')).toBe('secondary');
    expect(await variantOf(page, 'Critère suivant')).toBe('secondary');
  });
});

describe('champs : erreur visible autrement que par le texte (spec UI.0, §5.2)', () => {
  it('champ en erreur : bordure rouge de 2 px, message en rouge', async () => {
    const { page } = await open(web.creation, '/audits/nouveau', { javaScript: false });
    await page.locator('form').evaluate((form) => form.setAttribute('novalidate', ''));
    await page.getByRole('button', { name: 'Créer le brouillon' }).click();
    const name = page.getByLabel('Nom de l’audit');
    await expect.poll(() => name.getAttribute('aria-invalid')).toBe('true');
    const border = await name.evaluate((el) => {
      const css = getComputedStyle(el);
      return [css.borderTopColor, css.borderTopWidth];
    });
    expect(border).toEqual([DANGER, '2px']);
    // Spec UI.2, §5.3 : l'aide précède l'erreur dans `aria-describedby`.
    const describedBy = ((await name.getAttribute('aria-describedby')) ?? '').split(' ').at(-1);
    expect(
      await page
        .locator(`[id="${describedBy}"]`)
        .evaluate((el) => getComputedStyle(el).getPropertyValue('color')),
    ).toBe(DANGER);
  });
});

describe('listes déroulantes : flèche détachée du bord (spec UI.0, §10)', () => {
  it('flèche à 16 px du bord, texte qui ne passe pas dessous', async () => {
    const { page } = await open(web.creation, '/audits/nouveau');
    const css = await page
      .getByLabel('Type de page')
      .first()
      .evaluate((el) => {
        const { appearance, backgroundImage, backgroundPositionX, paddingRight } =
          getComputedStyle(el);
        return { appearance, backgroundImage, backgroundPositionX, paddingRight };
      });
    // La flèche du navigateur ignore la marge intérieure : elle est remplacée.
    expect(css.appearance).toBe('none');
    expect(css.backgroundImage).not.toBe('none');
    expect(css.backgroundPositionX).toContain('calc(100% - 16px)');
    expect(parseFloat(css.paddingRight)).toBeGreaterThanOrEqual(36);
  });

  it('couleurs imposées par le système : flèche du navigateur', async () => {
    const { page } = await open(web.creation, '/audits/nouveau');
    await page.emulateMedia({ forcedColors: 'active' });
    expect(
      await page
        .getByLabel('Type de page')
        .first()
        .evaluate((el) => getComputedStyle(el).appearance),
    ).toBe('auto');
  });
});

describe('affichage à 320 px : aucun défilement horizontal (spec UI.0, §1)', () => {
  const screens: [string, string, string][] = [
    ['accueil', web.full, '/'],
    ['liste des audits', web.full, '/audits'],
    ['nouvel audit', web.creation, '/audits/nouveau'],
    ['écran d’un critère', web.review, `/audits/${REVIEW_ID}/pages/page-1/criteres/1.1`],
    ['rapport', web.review, `/audits/${REPORT_ID}/rapport`],
    // Spec UI.4, §6 : vue d'ensemble à relire et terminée.
    ['vue d’ensemble à relire', web.review, `/audits/${REVIEW_ID}`],
    ['vue d’ensemble terminée', web.review, `/audits/${REPORT_ID}`],
    // Spec UI.5, §6 : grille d'une page.
    ['grille d’une page', web.review, `/audits/${REVIEW_ID}/pages/page-1`],
  ];
  const overflowAt320 = async (page: Page) => {
    await page.setViewportSize({ width: 320, height: 640 });
    return page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  };

  it.each(screens)('%s', async (_name, base, path) => {
    const { page } = await open(base, path);
    expect(await overflowAt320(page)).toBeLessThanOrEqual(1);
  });

  // Spec UI.5, §9 : la police du système est plus large sous Linux.
  it.each(screens)('%s, police large', async (_name, base, path) => {
    const { page } = await open(base, path);
    await useWideFont(page);
    expect(await overflowAt320(page)).toBeLessThanOrEqual(1);
  });
});

describe('liste des audits (spec UI.1, §5.3)', () => {
  /** Cellule `column` (0 = Audit) de la ligne dont le nom commence par `name`. */
  const cellOf = (page: Page, name: string, column: number) =>
    page
      .getByRole('table', { name: 'Audits enregistrés' })
      .locator('tbody tr')
      .filter({ has: page.getByRole('link', { name, exact: true }) })
      .locator('th, td')
      .nth(column);

  it('état : étiquette pleine, ton selon l’état', async () => {
    const { page } = await open(web.review, '/audits');
    const tag = (name: string) => cellOf(page, name, 1).locator('[data-tone]');
    expect(await tag('Maison des associations').getAttribute('data-tone')).toBe('success');
    expect(await tag('Maison des associations').getAttribute('data-fill')).toBe('solid');
    expect(await tag('Médiathèque des Tilleuls').getAttribute('data-tone')).toBe('pending');
  });

  it('avancement : barre décorative à côté du texte', async () => {
    const { page } = await open(web.review, '/audits');
    const cell = cellOf(page, 'Médiathèque des Tilleuls', 2);
    expect(await cell.locator('[aria-hidden="true"]').count()).toBe(1);
    expect(await cell.textContent()).toMatch(/^\d+ \/ \d+ critères$/);
  });

  it('320 px : lignes empilées, aucun mot coupé sur deux lignes', async () => {
    const { page } = await open(web.review, '/audits');
    await page.setViewportSize({ width: 320, height: 640 });
    const table = page.getByRole('table', { name: 'Audits enregistrés' });
    expect(
      await table
        .locator('tbody td')
        .first()
        .evaluate((td) => getComputedStyle(td).display),
    ).not.toBe('table-cell');
    // Chaque mot du corps du tableau tient sur une seule ligne (un seul rectangle).
    const cut = await table.locator('tbody').evaluate((tbody) => {
      const words: string[] = [];
      const walker = document.createTreeWalker(tbody, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const text = node.textContent ?? '';
        for (const match of text.matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(node, match.index);
          range.setEnd(node, match.index + match[0].length);
          const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
          if (tops.size > 1) words.push(match[0]);
        }
      }
      return words;
    });
    expect(cut).toEqual([]);
  });
});

describe('formulaire d’un audit (spec UI.2, §5)', () => {
  /** Rectangles des trois champs de la page 1. */
  async function pageFields(page: Page) {
    const row = page.getByRole('group', { name: 'Page 1' });
    const boxes = await Promise.all(
      ['Adresse', 'Libellé', 'Type de page'].map((label) => row.getByLabel(label).boundingBox()),
    );
    return boxes.map((box) => {
      if (box === null) throw new Error('champ invisible');
      return box;
    });
  }

  it('1280 px : les champs d’une page sur une ligne, l’adresse la plus large', async () => {
    const { page } = await open(web.creation, '/audits/nouveau');
    const [url, label, type] = await pageFields(page);
    expect(Math.abs((label?.y ?? 0) - (url?.y ?? 0))).toBeLessThanOrEqual(1);
    expect(Math.abs((type?.y ?? 0) - (url?.y ?? 0))).toBeLessThanOrEqual(1);
    expect(url?.width ?? 0).toBeGreaterThan(label?.width ?? 0);
  });

  it('320 px : les champs d’une page empilés', async () => {
    const { page } = await open(web.creation, '/audits/nouveau');
    await page.setViewportSize({ width: 320, height: 640 });
    const [url, label, type] = await pageFields(page);
    expect(label?.y ?? 0).toBeGreaterThan((url?.y ?? 0) + (url?.height ?? 0));
    expect(type?.y ?? 0).toBeGreaterThan((label?.y ?? 0) + (label?.height ?? 0));
  });

  it('message d’erreur dans le bloc de son champ (pas de paragraphe imbriqué)', async () => {
    const { page } = await open(web.creation, '/audits/nouveau', { javaScript: false });
    await page.locator('form').evaluate((form) => form.setAttribute('novalidate', ''));
    await page.getByRole('group', { name: 'Page 1' }).getByLabel('Adresse').fill('exemple.fr');
    await page.getByRole('button', { name: 'Créer le brouillon' }).click();
    await expect.poll(() => page.locator('[id="name-erreur"]').count()).toBe(1);
    for (const field of ['name', 'page-0-url']) {
      expect(
        await page
          .locator(`[id="${field}"]`)
          .evaluate(
            (input, id) => input.parentElement?.querySelector(`[id="${id}"]`) !== null,
            `${field}-erreur`,
          ),
        field,
      ).toBe(true);
    }
  });

  it('récapitulatif d’erreurs : encadré sur fond d’erreur', async () => {
    const { page } = await open(web.creation, '/audits/nouveau', { javaScript: false });
    await page.locator('form').evaluate((form) => form.setAttribute('novalidate', ''));
    await page.getByRole('button', { name: 'Créer le brouillon' }).click();
    const summary = page.getByRole('region', { name: /Le formulaire contient/ });
    await expect.poll(() => summary.count()).toBe(1);
    expect(await summary.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(
      'rgba(0, 0, 0, 0)',
    );
    expect(await summary.evaluate((el) => getComputedStyle(el).borderInlineStartWidth)).toBe('4px');
  });
});

describe('suppression d’un brouillon (spec UI.3)', () => {
  it('320 px : sans débordement, actions espacées, guillemet ouvrant jamais seul en fin de ligne', async () => {
    const { page } = await open(web.creation, '/audits/nouveau');
    await page.getByLabel('Nom de l’audit').fill('Jardin botanique');
    await page
      .getByRole('group', { name: 'Page 1' })
      .getByLabel('Adresse')
      .fill('https://exemple.fr/');
    await page.getByRole('button', { name: 'Créer le brouillon' }).click();
    await page.waitForURL(/\/audits\/[0-9a-f-]{36}$/);
    await page.goto(`${page.url()}/supprimer`);
    await page.setViewportSize({ width: 320, height: 640 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(1);
    const remove = await page
      .getByRole('button', { name: 'Supprimer définitivement' })
      .boundingBox();
    const cancel = await page
      .getByRole('main')
      .getByRole('link', { name: 'Annuler' })
      .boundingBox();
    if (remove === null || cancel === null) throw new Error('action invisible');
    const gap =
      cancel.y >= remove.y + remove.height
        ? cancel.y - (remove.y + remove.height)
        : cancel.x - (remove.x + remove.width);
    expect(gap).toBeGreaterThanOrEqual(8);
    // Aucune ligne du titre ne se termine par « « ».
    const lines = await page.getByRole('heading', { level: 1 }).evaluate((heading) => {
      const text = heading.firstChild;
      if (text === null) return [];
      const content = text.textContent ?? '';
      const ends: string[] = [];
      let top: number | null = null;
      for (let i = 0; i < content.length; i++) {
        const range = document.createRange();
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        const rect = range.getBoundingClientRect();
        if (rect.width === 0) continue;
        if (top !== null && Math.round(rect.top) > top) ends.push(content.slice(0, i).trimEnd());
        top = Math.round(rect.top);
      }
      return ends;
    });
    expect(lines.filter((line) => line.endsWith('«'))).toEqual([]);
  });
});
