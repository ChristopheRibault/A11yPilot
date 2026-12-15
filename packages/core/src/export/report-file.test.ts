import { describe, expect, it } from 'vitest';
import { loadRgaaReferential } from '../referential/index.ts';
import type {
  Attachment,
  AuditReport,
  AuditReportCriterion,
  NonConformity,
} from '../store/types.ts';
import { auditReportFixture, reportPageFixture, reportPagesFixture } from './export.fixture.ts';
import { REPORT_IMAGES_MAX_BYTES, reportFileOf, type ReportFileOptions } from './report-file.ts';

// Rapport HTML autonome (spec 5.7, §3 et §5).

const referential = loadRgaaReferential('4.1.2');
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
const PNG_URI = `data:image/png;base64,${Buffer.from(PNG).toString('base64')}`;

async function fileOf(
  report: AuditReport,
  options: Partial<ReportFileOptions> = {},
): Promise<{ name: string; html: string }> {
  const file = await reportFileOf(report, referential, {
    timeZone: 'Europe/Paris',
    readImage: () => Promise.resolve(PNG),
    ...options,
  });
  if (!file.ok) throw new Error(`rapport attendu, refusé : ${file.message}`);
  return {
    name: file.name,
    html: new TextDecoder('utf-8', { fatal: true }).decode(file.data),
  };
}

const htmlOf = async (report: AuditReport, options: Partial<ReportFileOptions> = {}) =>
  (await fileOf(report, options)).html;

/** Texte lu : sans style ni balises, espaces (insécables compris) ramenés à une espace simple. */
const textOf = (html: string): string =>
  html
    .replace(/<head>[\s\S]*?<\/head>/, '')
    .replaceAll(/<[^>]+>/g, ' ')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&')
    .replaceAll(/\s+/g, ' ');

/** Titres d'un niveau, dans l'ordre. */
const headingsOf = (html: string, level: number): string[] =>
  [...html.matchAll(new RegExp(`<h${level}\\b[^>]*>([\\s\\S]*?)</h${level}>`, 'g'))].map((match) =>
    textOf(match[1] ?? '').trim(),
  );

const nc = (overrides: Partial<NonConformity> = {}): NonConformity => ({
  description: 'Logo sans alternative textuelle.',
  recommendation: 'Ajouter un attribut alt.',
  impact: 'bloquant',
  quickWin: true,
  source: 'axe/image-alt',
  ...overrides,
});

const image = (id: number, overrides: Partial<Attachment> = {}): Attachment => ({
  id,
  pageId: 'page-1',
  criterion: '1.1',
  file: `00000000-0000-4000-8000-00000000000${id}.png`,
  mediaType: 'image/png',
  size: 10,
  caption: `Légende ${id}.`,
  createdAt: '2026-12-14T10:00:00.000Z',
  ...overrides,
});

/** Audit terminé d'une page, 1.1 non conforme avec la saisie donnée, le reste conforme. */
function reportWith(
  row: Partial<AuditReportCriterion>,
  overrides: Partial<AuditReport> = {},
): AuditReport {
  const page = reportPageFixture(referential);
  page.criteria = page.criteria.map((item) =>
    item.criterion === '1.1' ? { ...item, finalStatus: 'NC', ...row } : item,
  );
  return auditReportFixture(referential, { pages: [page], ...overrides });
}

describe('reportFileOf : fichier autonome', () => {
  it('nom du fichier, document complet, titre, un seul titre de niveau 1', async () => {
    const { name, html } = await fileOf(auditReportFixture(referential));
    expect(name).toBe('rapport-audit-mediatheque-des-tilleuls.html');
    expect(html).toMatch(/^<!doctype html>\n<html lang="fr">/i);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(html).toContain('<title>Rapport d’audit : Médiathèque des Tilleuls</title>');
    expect(headingsOf(html, 1)).toEqual(['Rapport d’audit : Médiathèque des Tilleuls']);
    expect(html).toMatch(/<main>[\s\S]*<\/main>/);
  });

  it('ni script, ni ressource distante, ni lien vers l’application, ni section repliée', async () => {
    const html = await htmlOf(reportWith({ nonConformities: [nc()], attachments: [image(1)] }));
    expect(html).not.toMatch(/<script|<link\b|<iframe|<details|@import|url\(/i);
    const targets = [...html.matchAll(/\b(?:src|href)="([^"]*)"/g)].map((match) => match[1] ?? '');
    expect(targets).toContain(PNG_URI);
    for (const target of targets) expect(target).toMatch(/^(?:#|data:image\/png;base64,)/);
  });

  it('sommaire : chaque lien mène à un identifiant unique du fichier', async () => {
    const html = await htmlOf(auditReportFixture(referential));
    const ids = [...html.matchAll(/\bid="([^"]*)"/g)].map((match) => match[1]);
    const links = [...html.matchAll(/href="#([^"]*)"/g)].map((match) => match[1]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(links.length).toBeGreaterThanOrEqual(5);
    for (const link of links) expect(ids).toContain(link);
  });
});

describe('reportFileOf : contenu (le même que l’écran du rapport)', () => {
  it('parties, pages et thématiques dans l’ordre', async () => {
    const html = await htmlOf(auditReportFixture(referential));
    expect(headingsOf(html, 2)).toEqual([
      'Synthèse',
      'Sommaire',
      'Échantillon',
      'Non-conformités par page',
      'Résultats par critère',
    ]);
    const headings = headingsOf(html, 3);
    expect(headings).toContain('Page 1 · Accueil');
    expect(headings).toContain('Page 3');
    expect(headings).toContain('1. Images');
    expect(headings).toContain('13. Consultation');
  });

  it('audit terminé : en-tête, taux, niveau, page non auditée, outil', async () => {
    const text = textOf(await htmlOf(auditReportFixture(referential)));
    for (const expected of [
      'Camille · RGAA 4.1.2 · terminé le 15 décembre 2026 à 00:30',
      '86,7 % des critères du RGAA version 4.1.2 sont respectés.',
      'Conformité partielle',
      'Taux moyen de conformité des pages : 92,8 %',
      'Échantillon incomplet : 1 page n’a pas pu être auditée (Page 2 · Absente).',
      'Page 1 · Accueil https://exemple.fr/ 89,7 %',
      'Non auditée',
      'Audit réalisé avec l’aide de A11Y Auditor 1.2.3 : propositions de l’outil relues et décidées par l’auditeur.',
    ]) {
      expect(text).toContain(expected);
    }
    expect(text).not.toContain('Relecture en cours');
  });

  it('106 critères, en tableaux à en-têtes : statut et pages en défaut', async () => {
    const html = await htmlOf(auditReportFixture(referential));
    const results = html.slice(html.indexOf('Résultats par critère</h2>'));
    expect(results.match(/<table\b/g)).toHaveLength(13);
    expect(results.match(/<caption\b/g)).toHaveLength(13);
    const rows = [...results.matchAll(/<tr>\s*<th scope="row">([\s\S]*?)<\/tr>/g)].map((match) =>
      textOf(match[1] ?? '').trim(),
    );
    expect(rows).toHaveLength(106);
    expect(rows[0]).toMatch(/^1\.1 .*alternative textuelle.* Non conforme Page 1, Page 3$/);
    expect(rows.find((row) => row.startsWith('5.1 '))).toMatch(/ Non applicable$/);
  });

  it('détail d’un critère non conforme ; critères sans saisie regroupés', async () => {
    const report = auditReportFixture(referential);
    const [first] = report.pages;
    if (first?.audited !== true) throw new Error('page auditée attendue');
    const row = first.criteria[0];
    if (row === undefined) throw new Error('critère attendu');
    row.nonConformities = [
      nc(),
      nc({
        description: 'Bandeau annoncé.',
        recommendation: null,
        impact: null,
        quickWin: false,
      }),
    ];
    row.comment = 'Vu avec l’équipe.';
    const text = textOf(await htmlOf(report));
    for (const expected of [
      'Critère 1.1 : ',
      'Logo sans alternative textuelle.',
      'Recommandation : Ajouter un attribut alt.',
      'Impact : Bloquant',
      'Facile à corriger',
      'Bandeau annoncé.',
      'Commentaire de l’auditeur : Vu avec l’équipe.',
      'Sans description : 1.2, 1.3, 3.1, 3.2, 3.3, 6.1, 6.2, 8.1, 8.2',
    ]) {
      expect(text).toContain(expected);
    }
  });

  it('audit non terminé : dit en tête, aucun taux, critères non testés', async () => {
    const page = reportPageFixture(referential, {}, (id) => (id === '1.1' ? 'C' : null));
    const text = textOf(
      await htmlOf(
        auditReportFixture(referential, { status: 'review', finishedAt: null, pages: [page] }),
      ),
    );
    expect(text).toContain('Relecture en cours : ');
    expect(text).toContain('Il reste 105 critères à décider.');
    expect(text.indexOf('Relecture en cours')).toBeLessThan(text.indexOf('Sommaire'));
    expect(text).toContain('Non testé');
    // « 200 % » figure dans l'intitulé officiel du 10.4 : on vise les taux.
    for (const rate of ['sont respectés', 'Taux moyen', 'Conformité partielle', 'Non conforme ']) {
      expect(text).not.toContain(rate);
    }
    expect(text).toContain('Page 1 · Accueil https://exemple.fr/ —');
  });

  it('aucune non-conformité : rien n’est annoncé à tort', async () => {
    const pages = reportPagesFixture(referential, 1);
    const text = textOf(await htmlOf(auditReportFixture(referential, { pages })));
    expect(text).toContain('Aucun critère non conforme');
    expect(text).toContain('100 % des critères');
    expect(text).not.toContain('Sans description');
  });

  it('plus de 20 pages : le rapport reste possible', async () => {
    const pages = reportPagesFixture(referential, 21);
    expect(textOf(await htmlOf(auditReportFixture(referential, { pages })))).toContain(
      'Page 21 · Titre 21',
    );
  });

  it('saisie restée sur un critère redevenu conforme : absente', async () => {
    const html = await htmlOf(
      reportWith({ finalStatus: 'C', nonConformities: [nc()], attachments: [image(1)] }),
    );
    expect(html).not.toContain('Logo sans alternative');
    expect(html).not.toContain('data:image');
  });
});

describe('reportFileOf : images de l’auditeur', () => {
  it('incluses, légende en texte de remplacement et visible', async () => {
    const asked: string[] = [];
    const html = await htmlOf(reportWith({ attachments: [image(1), image(2)] }), {
      readImage: (file) => {
        asked.push(file);
        return Promise.resolve(PNG);
      },
    });
    expect(asked).toEqual([image(1).file, image(2).file]);
    expect(html).toContain(`src="${PNG_URI}" alt="Légende 1."`);
    expect(html).toMatch(/<figcaption>Légende 2\.<\/figcaption>/);
    expect(html).not.toContain('non jointe');
  });

  it('plafond dépassé : image suivante non lue, légende gardée, nombre annoncé en tête', async () => {
    const asked: string[] = [];
    const html = await htmlOf(
      reportWith({
        attachments: [image(1, { size: 60 }), image(2, { size: 41 }), image(3, { size: 10 })],
      }),
      {
        maxImageBytes: 100,
        readImage: (file) => {
          asked.push(file);
          return Promise.resolve(PNG);
        },
      },
    );
    // Après la première image refusée, plus aucune n'est jointe : l'ordre reste compréhensible.
    expect(asked).toEqual([image(1).file]);
    expect(html.match(/data:image/g)).toHaveLength(1);
    const text = textOf(html);
    expect(text).toContain('Légende 2. (image non jointe)');
    expect(text).toContain('Légende 3. (image non jointe)');
    const notice =
      '2 images ne sont pas jointes à ce fichier : leur légende est affichée à leur place.';
    expect(text).toContain(notice);
    expect(text.indexOf(notice)).toBeLessThan(text.indexOf('Sommaire'));
  });

  it('plafond atteint exactement : jointe ; plafond par défaut de 20 Mio', async () => {
    const report = reportWith({ attachments: [image(1, { size: 100 })] });
    expect(await htmlOf(report, { maxImageBytes: 100 })).toContain('data:image');
    expect(REPORT_IMAGES_MAX_BYTES).toBe(20_971_520);
  });

  it('fichier disparu : non jointe, les suivantes le sont', async () => {
    const html = await htmlOf(reportWith({ attachments: [image(1), image(2)] }), {
      readImage: (file) => Promise.resolve(file === image(1).file ? null : PNG),
    });
    const text = textOf(html);
    expect(text).toContain('Légende 1. (image non jointe)');
    expect(html).toContain('alt="Légende 2."');
    expect(text).toContain(
      '1 image n’est pas jointe à ce fichier : sa légende est affichée à sa place.',
    );
  });
});

describe('reportFileOf : textes hostiles et refus', () => {
  it('toute saisie est échappée', async () => {
    const hostile = '"><script>alert(1)</script>&\'';
    const report = reportWith(
      {
        nonConformities: [nc({ description: hostile, recommendation: hostile })],
        comment: hostile,
        attachments: [image(1, { caption: hostile })],
      },
      { name: hostile, auditor: hostile },
    );
    const [page] = report.pages;
    if (page === undefined) throw new Error('page attendue');
    page.planned = { url: 'https://exemple.fr/?a=1&b="2"', label: hostile };
    const html = await htmlOf(report);
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain(`alt="&quot;&gt;&lt;script&gt;`);
    expect(textOf(html).split(hostile).length).toBeGreaterThanOrEqual(8);
  });

  it.each(['draft', 'running', 'interrupted'] as const)('audit %s : refusé', async (status) => {
    expect(
      await reportFileOf(auditReportFixture(referential, { status }), referential, {
        timeZone: 'Europe/Paris',
        readImage: () => Promise.resolve(null),
      }),
    ).toEqual({ ok: false, message: 'Cet audit n’a pas encore de résultats.' });
  });
});
