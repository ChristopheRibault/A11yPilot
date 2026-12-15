import {
  loadRgaaReferential,
  openSqliteAuditRepository,
  type Finding,
  type SampleAudit,
} from '@a11y-auditor/core/store';
import {
  CAPTURE_PAGE_1,
  DOM_PAGE_1,
  reportInfoFixture,
  sampleAuditFixture,
} from '@a11y-auditor/core/testing/unit';
import { describe, expect, it, onTestFinished } from 'vitest';
import { testContext } from '../testing.ts';
import { AuditNotFoundError } from './audits.ts';
import {
  FILE_SECURITY_HEADERS,
  FINDING_LEVEL_LABELS,
  evidenceView,
  findingDetailGroups,
  findingView,
  formatMeasure,
  getUnmappedScreen,
  readEvidenceFile,
  unfoldedByDefault,
  unmappedSummary,
} from './evidence.ts';
import { ReviewNotFoundError } from './review.ts';

// Preuves (spec 5.4, §3 à §5) : affichage des constats, fichiers de l'outil, constats hors grille.

const referential = loadRgaaReferential('4.1.2');
const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
const OTHER_ID = '0b7e2a4c-8d1f-4e3a-b5c6-7d8e9f0a1b2c';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 4, 5, 6]);

const finding = (overrides: Partial<Finding> = {}): Finding => ({
  criterion: '1.1',
  detector: 'axe',
  ruleId: 'image-alt',
  level: 'certain',
  message: 'Image sans alternative',
  evidence: [{ kind: 'element', selector: 'img.logo' }],
  ...overrides,
});

describe('formatMeasure : mesures en français (spec 5.4, §3)', () => {
  it('nom, valeur, unité, attendu', () => {
    expect(
      formatMeasure({
        kind: 'measure',
        name: 'contraste',
        value: 4.1,
        unit: ':1',
        expected: '≥ 4.5',
      }),
    ).toBe('contraste : 4,1 :1 (attendu : ≥ 4.5)');
  });

  it('séparateur des milliers et virgule décimale du français ; sans unité ni attendu', () => {
    expect(formatMeasure({ kind: 'measure', name: 'écart', value: 1234.5, unit: 'px' })).toBe(
      'écart : 1 234,5 px',
    );
    expect(formatMeasure({ kind: 'measure', name: 'éléments', value: 3 })).toBe('éléments : 3');
    expect(formatMeasure({ kind: 'measure', name: 'excédent', value: -2, expected: '0' })).toBe(
      'excédent : -2 (attendu : 0)',
    );
  });
});

describe('evidenceView : une preuve prête à afficher (spec 5.4, §3)', () => {
  it('élément : sélecteur, extrait HTML ou null', () => {
    expect(
      evidenceView(
        { kind: 'element', selector: 'img.logo', html: '<img src="a.png">' },
        AUDIT_ID,
        'm',
      ),
    ).toEqual({ kind: 'element', selector: 'img.logo', html: '<img src="a.png">' });
    expect(evidenceView({ kind: 'element', selector: '#a' }, AUDIT_ID, 'm')).toEqual({
      kind: 'element',
      selector: '#a',
      html: null,
    });
  });

  it('extrait : libellé, ou « Extrait » sans libellé', () => {
    expect(
      evidenceView({ kind: 'excerpt', label: 'Fichier', value: 'logo.png' }, AUDIT_ID, 'm'),
    ).toEqual({ kind: 'excerpt', label: 'Fichier', value: 'logo.png' });
    expect(evidenceView({ kind: 'excerpt', value: 'En savoir plus' }, AUDIT_ID, 'm')).toEqual({
      kind: 'excerpt',
      label: 'Extrait',
      value: 'En savoir plus',
    });
  });

  it('mesure : texte formaté', () => {
    expect(
      evidenceView({ kind: 'measure', name: 'écart', value: 120, unit: 'px' }, AUDIT_ID, 'm'),
    ).toEqual({ kind: 'measure', text: 'écart : 120 px' });
  });

  it('capture : adresse de la preuve dans l’audit, texte de remplacement tiré du message', () => {
    expect(
      evidenceView(
        { kind: 'screenshot', ref: 'page-1/keyboard/piege.png' },
        AUDIT_ID,
        'Piège au clavier',
      ),
    ).toEqual({
      kind: 'screenshot',
      href: `/audits/${AUDIT_ID}/preuves/page-1/keyboard/piege.png`,
      alt: 'Capture de l’outil : Piège au clavier',
    });
  });
});

describe('findingView : un constat prêt à afficher (spec 5.4, §3)', () => {
  it('niveau, test, message, recommandation, documentation, preuves dans l’ordre', () => {
    expect(
      findingView(
        finding({
          test: '1.1.1',
          recommendation: 'Ajouter un attribut alt.',
          helpUrl: 'https://dequeuniversity.com/rules/axe/4.14/image-alt?lang=fr',
          evidence: [
            { kind: 'element', selector: 'img.logo' },
            { kind: 'excerpt', label: 'Fichier', value: 'logo.png' },
          ],
        }),
        AUDIT_ID,
      ),
    ).toEqual({
      levelLabel: 'Constat certain',
      test: 'Test 1.1.1',
      message: 'Image sans alternative',
      recommendation: 'Ajouter un attribut alt.',
      help: {
        href: 'https://dequeuniversity.com/rules/axe/4.14/image-alt?lang=fr',
        label: 'Documentation de la règle (dequeuniversity.com)',
      },
      evidence: [
        { kind: 'element', selector: 'img.logo', html: null },
        { kind: 'excerpt', label: 'Fichier', value: 'logo.png' },
      ],
    });
  });

  it('sans test, recommandation ni documentation : null ; libellés des trois niveaux', () => {
    expect(findingView(finding({ level: 'review' }), AUDIT_ID)).toMatchObject({
      levelLabel: 'À vérifier',
      test: null,
      recommendation: null,
      help: null,
    });
    expect(findingView(finding({ level: 'ai' }), AUDIT_ID).levelLabel).toBe('Proposition de l’IA');
    expect(FINDING_LEVEL_LABELS).toEqual({
      certain: 'Constat certain',
      review: 'À vérifier',
      ai: 'Proposition de l’IA',
    });
  });

  it('capture : texte de remplacement tiré du message du constat', () => {
    const view = findingView(
      finding({
        detector: 'keyboard',
        ruleId: 'keyboard-trap',
        message: 'Piège au clavier',
        evidence: [
          { kind: 'element', selector: '#piege' },
          { kind: 'screenshot', ref: 'page-1/keyboard/piege.png' },
        ],
      }),
      AUDIT_ID,
    );
    expect(view.evidence[1]).toEqual({
      kind: 'screenshot',
      href: `/audits/${AUDIT_ID}/preuves/page-1/keyboard/piege.png`,
      alt: 'Capture de l’outil : Piège au clavier',
    });
  });
});

describe('findingDetailGroups : constats regroupés par règle (spec 5.4, §5)', () => {
  it('ordre de première apparition, message du premier, décompte, tous les constats', () => {
    const findings = [
      finding({ message: 'Premier', evidence: [{ kind: 'element', selector: '#a' }] }),
      finding({ ruleId: 'autre', message: 'Autre règle' }),
      finding({ message: 'Deuxième', evidence: [{ kind: 'element', selector: '#b' }] }),
      finding({ detector: 'html-checks', message: 'Même règle, autre détecteur' }),
    ];
    const groups = findingDetailGroups(findings, AUDIT_ID);
    expect(groups.map((g) => [g.source, g.message, g.count])).toEqual([
      ['axe/image-alt', 'Premier', 2],
      ['axe/autre', 'Autre règle', 1],
      ['html-checks/image-alt', 'Même règle, autre détecteur', 1],
    ]);
    // Spec UI.7, §3.3 : le message de la règle n'est pas répété sur le constat.
    expect(groups[0]?.findings.map((f) => f.message)).toEqual([null, 'Deuxième']);
    expect(findingDetailGroups([], AUDIT_ID)).toEqual([]);
  });

  it('niveau, recommandation et documentation de la règle (spec UI.7, §5)', () => {
    const helpUrl = 'https://exemple.fr/regle';
    const help = { href: helpUrl, label: 'Documentation de la règle (exemple.fr)' };
    const [group] = findingDetailGroups(
      [
        finding({ level: 'review' }),
        finding({ level: 'ai', recommendation: 'Corriger.', helpUrl }),
        finding({ level: 'certain', recommendation: 'Autre piste.' }),
      ],
      AUDIT_ID,
    );
    // `certain` si l'un des constats l'est ; première recommandation, première documentation.
    expect(group).toMatchObject({ level: 'certain', recommendation: 'Corriger.', help });
    const [first] = findingDetailGroups(
      [finding({ level: 'review' }), finding({ level: 'ai' })],
      AUDIT_ID,
    );
    expect(first).toMatchObject({ level: 'review', recommendation: null, help: null });
  });

  it('constat : seulement ce qui diffère de la règle ; test et preuves toujours (spec UI.7, §3.3)', () => {
    const [group] = findingDetailGroups(
      [
        finding({ test: '1.1.1', recommendation: 'Corriger.', helpUrl: 'https://exemple.fr/a' }),
        finding({
          level: 'review',
          message: 'Autre image',
          recommendation: 'Autre piste.',
          helpUrl: 'https://exemple.fr/b',
        }),
      ],
      AUDIT_ID,
    );
    expect(group?.findings).toEqual([
      {
        levelLabel: null,
        test: 'Test 1.1.1',
        message: null,
        recommendation: null,
        help: null,
        evidence: [{ kind: 'element', selector: 'img.logo', html: null }],
      },
      {
        levelLabel: 'À vérifier',
        test: null,
        message: 'Autre image',
        recommendation: 'Autre piste.',
        help: { href: 'https://exemple.fr/b', label: 'Documentation de la règle (exemple.fr)' },
        evidence: [{ kind: 'element', selector: 'img.logo', html: null }],
      },
    ]);
  });

  it('détail déplié jusqu’à 3 constats (spec UI.7, §3.2)', () => {
    expect([1, 3, 4, 10].map(unfoldedByDefault)).toEqual([true, true, false, false]);
  });

  it('résumé accordé (spec UI.7, §3.1)', () => {
    const summary = (findings: Finding[]) =>
      unmappedSummary(findingDetailGroups(findings, AUDIT_ID));
    expect(summary([finding()])).toBe('1 constat, 1 règle');
    expect(summary([finding(), finding()])).toBe('2 constats, 1 règle');
    expect(summary([finding(), finding(), finding({ ruleId: 'autre' })])).toBe(
      '3 constats, 2 règles',
    );
    expect(summary([])).toBeNull();
  });
});

/** Base en mémoire ; les instantanés de l'audit vont dans l'entrepôt du contexte. */
async function setup(audit: SampleAudit = sampleAuditFixture(referential), id = AUDIT_ID) {
  const repository = openSqliteAuditRepository(':memory:', {
    now: () => new Date('2026-12-14T09:00:00.000Z'),
  });
  onTestFinished(() => repository.close());
  const ctx = testContext(repository);
  await repository.saveAudit({
    id,
    name: 'Médiathèque des Tilleuls',
    auditor: 'Camille',
    audit,
    info: reportInfoFixture(referential),
    artifacts: ctx.artifactsFor(id),
  });
  return { ctx, repository };
}

describe('getUnmappedScreen : constats hors grille (spec 5.4, §5)', () => {
  it('en-tête, lien vers la grille, groupes de constats hors grille', async () => {
    const { ctx } = await setup();
    const screen = getUnmappedScreen(ctx, AUDIT_ID, 'page-1');
    expect(screen).toMatchObject({
      auditId: AUDIT_ID,
      auditTitle: 'Médiathèque des Tilleuls',
      auditHref: `/audits/${AUDIT_ID}`,
      page: {
        id: 'page-1',
        title: 'Accueil',
        url: 'https://exemple.fr/',
        href: `/audits/${AUDIT_ID}/pages/page-1`,
        heading: 'Page 1 · Accueil',
      },
      summary: '1 constat, 1 règle',
    });
    expect(screen.groups).toEqual([
      {
        source: 'axe/regle-inconnue',
        level: 'review',
        message: 'Règle non rattachée',
        recommendation: null,
        help: null,
        count: 1,
        findings: [
          {
            levelLabel: null,
            test: null,
            message: null,
            recommendation: null,
            help: null,
            evidence: [{ kind: 'element', selector: '#x', html: null }],
          },
        ],
      },
    ]);
    expect(getUnmappedScreen(ctx, AUDIT_ID, 'page-3').groups).toEqual([]);
  });

  it('audit inconnu → AuditNotFoundError ; page non auditable ou inconnue → ReviewNotFoundError', async () => {
    const { ctx } = await setup();
    expect(() => getUnmappedScreen(ctx, OTHER_ID, 'page-1')).toThrow(AuditNotFoundError);
    expect(() => getUnmappedScreen(ctx, AUDIT_ID, 'page-2')).toThrow(ReviewNotFoundError);
    expect(() => getUnmappedScreen(ctx, AUDIT_ID, 'page-9')).toThrow(ReviewNotFoundError);
  });
});

describe('readEvidenceFile : fichiers de l’outil (spec 5.4, §4.1)', () => {
  const immutable = 'private, max-age=31536000, immutable';

  it('capture d’un constat : PNG, en-têtes de sécurité, cache longue durée', async () => {
    const { ctx } = await setup();
    await ctx.artifactsFor(AUDIT_ID).put('page-1/keyboard/piege.png', PNG);
    const served = await readEvidenceFile(ctx, AUDIT_ID, ['page-1', 'keyboard', 'piege.png']);
    expect(served?.body).toEqual(PNG);
    expect(served?.headers).toEqual({
      ...FILE_SECURITY_HEADERS,
      'Content-Type': 'image/png',
      'Cache-Control': immutable,
    });
    expect(FILE_SECURITY_HEADERS).toEqual({
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
  });

  it('instantané : capture pleine page, DOM rendu servi en texte brut, jamais en HTML', async () => {
    const { ctx } = await setup();
    const capture = await readEvidenceFile(ctx, AUDIT_ID, ['page-1', 'snapshot', 'capture.png']);
    expect(capture?.body).toEqual(CAPTURE_PAGE_1);
    const dom = await readEvidenceFile(ctx, AUDIT_ID, ['page-1', 'snapshot', 'dom.html']);
    expect(new TextDecoder().decode(dom?.body)).toBe(DOM_PAGE_1);
    expect(dom?.headers).toEqual({
      ...FILE_SECURITY_HEADERS,
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': 'inline; filename="dom-page-1.txt"',
      'Cache-Control': immutable,
    });
  });

  it('clé non citée par la base : null, même si le fichier existe', async () => {
    const { ctx } = await setup();
    await ctx.artifactsFor(AUDIT_ID).put('page-1/keyboard/autre.png', PNG);
    expect(await readEvidenceFile(ctx, AUDIT_ID, ['page-1', 'keyboard', 'autre.png'])).toBeNull();
  });

  it('clé citée dont le fichier manque : null', async () => {
    const { ctx } = await setup();
    expect(await readEvidenceFile(ctx, AUDIT_ID, ['page-1', 'keyboard', 'piege.png'])).toBeNull();
  });

  it('clé d’un autre audit ou audit inconnu : null', async () => {
    const { ctx } = await setup();
    await ctx.artifactsFor(AUDIT_ID).put('page-1/keyboard/piege.png', PNG);
    expect(await readEvidenceFile(ctx, OTHER_ID, ['page-1', 'keyboard', 'piege.png'])).toBeNull();
  });

  it('clé hors du format de l’entrepôt : null, sans erreur', async () => {
    const { ctx } = await setup();
    for (const segments of [
      [],
      ['..', 'page-1', 'snapshot', 'dom.html'],
      ['page-1', '..', 'page-1', 'snapshot', 'dom.html'],
      ['page-1', 'Snapshot', 'dom.html'],
      ['page-1', '', 'dom.html'],
      ['page-1/snapshot/dom.html'],
    ]) {
      expect(await readEvidenceFile(ctx, AUDIT_ID, segments), segments.join('|')).toBeNull();
    }
  });

  it('extension autre que .png ou .html : null, même citée par la base', async () => {
    const audit = sampleAuditFixture(referential);
    const page = audit.pages[0];
    const run =
      page?.audit.ok === true ? page.audit.runs.find((r) => r.detector === 'keyboard') : undefined;
    if (run?.outcome !== 'succeeded') throw new Error('exécution keyboard attendue');
    const [trap] = run.result.findings;
    if (trap === undefined) throw new Error('constat du piège attendu');
    trap.evidence = [
      { kind: 'element', selector: '#piege' },
      { kind: 'screenshot', ref: 'page-1/keyboard/piege.svg' },
    ];
    const { ctx } = await setup(audit);
    await ctx.artifactsFor(AUDIT_ID).put('page-1/keyboard/piege.svg', PNG);
    expect(await readEvidenceFile(ctx, AUDIT_ID, ['page-1', 'keyboard', 'piege.svg'])).toBeNull();
  });
});
