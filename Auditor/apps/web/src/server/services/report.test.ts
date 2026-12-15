import {
  createMemoryArtifactStore,
  loadRgaaReferential,
  openSqliteAuditRepository,
  type AuditRepository,
  type NonConformity,
} from '@a11y-auditor/core/store';
import {
  RATE_EXAMPLE_FAILED,
  rateExampleStatuses,
  recordStatuses,
  reportInfoFixture,
  sampleAuditFixture,
  sampleAuditSubset,
} from '@a11y-auditor/core/testing/unit';
import { describe, expect, it, onTestFinished } from 'vitest';
import { testContext } from '../testing.ts';
import { AuditNotFoundError } from './audits.ts';
import { createAudit } from './drafts.ts';
import { finishAudit } from './finish.ts';
import { getReportScreen } from './report.ts';
import { plainText } from './review.ts';

// Rapport d'audit consultable (spec 5.5, §5.2) : décisions de l'auditeur seulement.

const referential = loadRgaaReferential('4.1.2');
const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
const COMPLETE_ID = '4d5e6f70-8192-4a34-9c5d-6e7f8091a2b3';
/** Espace insécable (avant « % »). */
const NBSP = String.fromCodePoint(0xa0);
const EXAMPLE = rateExampleStatuses(referential);
const ALL_NA = Object.fromEntries(referential.criteria.map((c) => [c.id, 'NA' as const]));

async function setup() {
  let current = new Date('2026-12-14T09:00:00.000Z');
  const repository: AuditRepository = openSqliteAuditRepository(':memory:', {
    now: () => current,
  });
  onTestFinished(() => repository.close());
  const ctx = testContext(repository);
  await repository.saveAudit({
    id: AUDIT_ID,
    name: 'Médiathèque des Tilleuls',
    auditor: 'Camille',
    audit: sampleAuditFixture(referential),
    info: reportInfoFixture(referential),
    artifacts: createMemoryArtifactStore(),
  });
  const setNow = (iso: string) => void (current = new Date(iso));
  /** Statuts de l'exemple (86,7 %), puis fin d'audit à 18:00, heure de Paris. */
  const finishExample = () => {
    recordStatuses(repository, AUDIT_ID, EXAMPLE);
    setNow('2026-12-14T17:00:00.000Z');
    finishAudit(ctx, AUDIT_ID);
  };
  return { ctx, repository, setNow, finishExample };
}

const nc = (overrides: Partial<NonConformity> = {}): NonConformity => ({
  description: 'Logo sans alternative textuelle.',
  recommendation: 'Ajouter alt="Médiathèque des Tilleuls".',
  impact: 'bloquant',
  quickWin: true,
  source: 'axe/image-alt',
  ...overrides,
});

describe('getReportScreen : accès (spec 5.5, §5.2)', () => {
  it('audit inconnu ou sans résultats (brouillon) : AuditNotFoundError', async () => {
    const { ctx } = await setup();
    expect(() => getReportScreen(ctx, '00000000-0000-4000-8000-00000000ffff')).toThrow(
      AuditNotFoundError,
    );
    const draft = createAudit(ctx, {
      name: 'Jardin botanique',
      auditor: '',
      noAi: true,
      pages: [{ url: 'https://exemple.fr/jardin', label: '', type: 'autre' }],
    });
    if (!draft.ok) throw new Error('brouillon attendu');
    expect(() => getReportScreen(ctx, draft.id)).toThrow(AuditNotFoundError);
  });
});

describe('getReportScreen : en-tête et synthèse', () => {
  it('audit à relire : en-tête, ni taux ni date de fin, critères restants', async () => {
    const { ctx } = await setup();
    expect(getReportScreen(ctx, AUDIT_ID)).toMatchObject({
      auditId: AUDIT_ID,
      title: 'Médiathèque des Tilleuls',
      auditHref: `/audits/${AUDIT_ID}`,
      status: 'review',
      statusLabel: 'À relire',
      // Spec UI.8, §3.1 : auditeur, référentiel et date de fin sur une seule ligne.
      metaLine: 'Camille · RGAA 4.1.2',
      toolLabel:
        'Audit réalisé avec l’aide de A11Y Auditor 0.0.0 : propositions de l’outil relues et décidées par l’auditeur.',
      pendingMessage:
        'Relecture en cours : le taux de conformité sera calculé quand chaque critère aura un statut. Il reste 212 critères à décider.',
      rate: null,
    });
  });

  it('à relire, tout décidé : pas encore de taux (l’audit n’est pas terminé)', async () => {
    const { ctx, repository } = await setup();
    recordStatuses(repository, AUDIT_ID, EXAMPLE);
    expect(getReportScreen(ctx, AUDIT_ID)).toMatchObject({
      pendingMessage:
        'Relecture en cours : le taux de conformité sera calculé à la fin de l’audit.',
      rate: null,
    });
  });

  it('audit terminé : date de fin, taux, niveau, taux moyen, décomptes', async () => {
    const { ctx, finishExample } = await setup();
    finishExample();
    expect(getReportScreen(ctx, AUDIT_ID)).toMatchObject({
      status: 'done',
      statusLabel: 'Terminé',
      metaLine: 'Camille · RGAA 4.1.2 · terminé le 14 décembre 2026 à 18:00',
      pendingMessage: null,
      rate: {
        sentence: `86,7${NBSP}% des critères du RGAA version 4.1.2 sont respectés.`,
        globalLabel: `86,7${NBSP}%`,
        levelLabel: 'Conformité partielle',
        averageLabel: `Taux moyen de conformité des pages : 92,8${NBSP}%`,
        counts: { compliant: 85, failed: 13, notApplicable: 8 },
      },
    });
  });

  it('page non auditable : annoncée, hors du taux ; échantillon complet : aucune annonce', async () => {
    const { ctx, repository } = await setup();
    expect(getReportScreen(ctx, AUDIT_ID).sampleWarning).toBe(
      'Échantillon incomplet : 1 page n’a pas pu être auditée (Page 2 · Absente). Elle n’entre pas dans le taux.',
    );
    await repository.saveAudit({
      id: COMPLETE_ID,
      audit: sampleAuditSubset(referential, ['page-1', 'page-3']),
      info: reportInfoFixture(referential),
      artifacts: createMemoryArtifactStore(),
    });
    expect(getReportScreen(ctx, COMPLETE_ID).sampleWarning).toBeNull();
  });

  it('tout est non applicable : pas de taux, message', async () => {
    const { ctx, repository } = await setup();
    recordStatuses(repository, AUDIT_ID, { 'page-1': ALL_NA, 'page-3': ALL_NA });
    finishAudit(ctx, AUDIT_ID);
    expect(getReportScreen(ctx, AUDIT_ID).rate).toMatchObject({
      sentence: 'Tous les critères sont non applicables : pas de taux.',
      globalLabel: null,
      levelLabel: null,
    });
  });
});

describe('getReportScreen : échantillon', () => {
  it('pages dans l’ordre du plan : titre, type, adresse ; taux « — » tant que l’audit n’est pas terminé', async () => {
    const { ctx } = await setup();
    expect(getReportScreen(ctx, AUDIT_ID).pages).toEqual([
      {
        id: 'page-1',
        heading: 'Page 1 · Accueil',
        typeLabel: 'Accueil',
        url: 'https://exemple.fr/',
        rateLabel: '—',
      },
      {
        id: 'page-2',
        heading: 'Page 2 · Absente',
        typeLabel: null,
        url: 'https://exemple.fr/absente',
        rateLabel: 'Non auditée',
      },
      {
        id: 'page-3',
        heading: 'Page 3',
        typeLabel: 'Contact',
        url: 'https://exemple.fr/contact?x=1',
        rateLabel: '—',
      },
    ]);
  });

  it('audit terminé : taux de chaque page ; page entièrement non applicable : « Sans objet »', async () => {
    const { ctx, repository } = await setup();
    recordStatuses(repository, AUDIT_ID, { 'page-1': EXAMPLE['page-1'], 'page-3': ALL_NA });
    finishAudit(ctx, AUDIT_ID);
    expect(getReportScreen(ctx, AUDIT_ID).pages.map((page) => page.rateLabel)).toEqual([
      `89,7${NBSP}%`,
      'Non auditée',
      'Sans objet',
    ]);
  });
});

describe('getReportScreen : résultats par critère', () => {
  it('106 critères par thématique, intitulés sans liens ; non testé tant que rien n’est décidé', async () => {
    const { ctx } = await setup();
    const { themes } = getReportScreen(ctx, AUDIT_ID);
    expect(themes.map((theme) => [theme.number, theme.title])).toEqual(
      referential.themes.map((theme) => [theme.number, theme.title]),
    );
    const rows = themes.flatMap((theme) => theme.rows);
    expect(rows.map((row) => row.criterion)).toEqual(referential.criteria.map((c) => c.id));
    expect(rows.map((row) => row.title)).toEqual(
      referential.criteria.map((c) => plainText(c.title)),
    );
    expect(new Set(rows.map((row) => row.statusLabel))).toEqual(new Set(['Non testé']));
    expect(rows.every((row) => row.failedPages.length === 0)).toBe(true);
  });

  it('statut sur l’échantillon et pages non conformes', async () => {
    const { ctx, finishExample } = await setup();
    finishExample();
    const rows = new Map(
      getReportScreen(ctx, AUDIT_ID).themes.flatMap((theme) =>
        theme.rows.map((row) => [row.criterion, row] as const),
      ),
    );
    expect(rows.get('1.1')).toMatchObject({
      status: 'not_validated',
      statusLabel: 'Non conforme',
      failedPages: ['Page 1', 'Page 3'],
    });
    expect(rows.get('1.2')).toMatchObject({ statusLabel: 'Non conforme', failedPages: ['Page 1'] });
    expect(rows.get('10.1')).toMatchObject({ failedPages: ['Page 3'] });
    expect(rows.get('4.1')).toMatchObject({
      status: 'validated',
      statusLabel: 'Conforme',
      failedPages: [],
    });
    expect(rows.get('5.1')).toMatchObject({
      status: 'not_applicable',
      statusLabel: 'Non applicable',
      failedPages: [],
    });
  });
});

describe('getReportScreen : non-conformités par page', () => {
  it('critères non conformes de chaque page auditée, dans l’ordre du référentiel', async () => {
    const { ctx, finishExample } = await setup();
    finishExample();
    const { failures } = getReportScreen(ctx, AUDIT_ID);
    expect(failures.map((page) => [page.anchor, page.heading, page.url, page.countLabel])).toEqual([
      [
        'non-conformites-page-1',
        'Page 1 · Accueil',
        'https://exemple.fr/',
        '10 critères non conformes',
      ],
      [
        'non-conformites-page-3',
        'Page 3',
        'https://exemple.fr/contact?x=1',
        '4 critères non conformes',
      ],
    ]);
    // Spec UI.8, §3.4 : rien n'est saisi, tous les critères sont dans la liste « sans détail ».
    expect(failures.map((page) => page.detailed)).toEqual([[], []]);
    expect(failures.map((page) => page.undetailed.map((c) => c.criterion))).toEqual([
      [...RATE_EXAMPLE_FAILED['page-1']],
      [...RATE_EXAMPLE_FAILED['page-3']],
    ]);
    expect(failures[1]?.undetailed[0]).toEqual({
      criterion: '1.1',
      reviewHref: `/audits/${AUDIT_ID}/pages/page-3/criteres/1.1`,
    });
  });

  it('détail : non-conformités (impact, facile à corriger), commentaire, images de l’auditeur', async () => {
    const { ctx, repository } = await setup();
    repository.saveReview({
      auditId: AUDIT_ID,
      pageId: 'page-1',
      criterion: '1.1',
      revision: 0,
      status: 'NC',
      origin: 'manual',
      comment: 'Deux images concernées.',
      nonConformities: [
        nc(),
        nc({ description: 'Bandeau', recommendation: null, impact: null, quickWin: false }),
      ],
    });
    const image = repository.addAttachment({
      auditId: AUDIT_ID,
      pageId: 'page-1',
      criterion: '1.1',
      file: '3f2a1b0c-4d5e-4f60-8a7b-9c0d1e2f3a4b.png',
      mediaType: 'image/png',
      size: 1234,
      caption: 'Logo du bandeau.',
    });
    const criterion = getReportScreen(ctx, AUDIT_ID).failures[0]?.detailed[0];
    expect(criterion).toMatchObject({
      criterion: '1.1',
      title: plainText(referential.criteria[0]?.title ?? ''),
      reviewHref: `/audits/${AUDIT_ID}/pages/page-1/criteres/1.1`,
      nonConformities: [
        {
          description: 'Logo sans alternative textuelle.',
          recommendation: 'Ajouter alt="Médiathèque des Tilleuls".',
          impact: 'bloquant',
          impactLabel: 'Bloquant',
          quickWin: true,
        },
        {
          description: 'Bandeau',
          recommendation: null,
          impact: null,
          impactLabel: null,
          quickWin: false,
        },
      ],
      comment: 'Deux images concernées.',
      images: [{ href: `/audits/${AUDIT_ID}/images/${image.id}`, caption: 'Logo du bandeau.' }],
    });
  });

  it('non-conformités gardées sur un critère qui n’est plus non conforme : absentes du rapport', async () => {
    const { ctx, repository } = await setup();
    repository.saveReview({
      auditId: AUDIT_ID,
      pageId: 'page-1',
      criterion: '1.1',
      revision: 0,
      status: 'C',
      origin: 'manual',
      comment: null,
      nonConformities: [nc()],
    });
    expect(getReportScreen(ctx, AUDIT_ID).failures).toEqual([
      expect.objectContaining({ id: 'page-1', detailed: [], undetailed: [] }),
      expect.objectContaining({ id: 'page-3', detailed: [], undetailed: [] }),
    ]);
  });
});

// Spec UI.8 : synthèse et présentation du rapport.
describe('getReportScreen : décomptes et détail (spec UI.8, §5.1)', () => {
  const review = (
    repository: AuditRepository,
    pageId: string,
    criterion: string,
    input: { status?: 'C' | 'NC'; comment?: string; nonConformities?: NonConformity[] },
  ) =>
    repository.saveReview({
      auditId: AUDIT_ID,
      pageId,
      criterion,
      revision: 0,
      status: input.status ?? 'NC',
      origin: 'manual',
      comment: input.comment ?? null,
      nonConformities: input.nonConformities ?? [],
    });

  it('non-conformités : total, impact du plus grave au non précisé, faciles à corriger', async () => {
    const { ctx, repository } = await setup();
    expect(getReportScreen(ctx, AUDIT_ID).nonConformities).toEqual({
      total: 0,
      byImpact: [],
      quickWinLabel: null,
    });
    review(repository, 'page-1', '1.1', {
      nonConformities: [nc({ impact: null, quickWin: false }), nc(), nc({ impact: 'mineur' })],
    });
    review(repository, 'page-3', '1.1', { nonConformities: [nc({ quickWin: false })] });
    // Critère redevenu conforme : ses non-conformités gardées ne comptent pas.
    review(repository, 'page-1', '3.1', { status: 'C', nonConformities: [nc()] });
    expect(getReportScreen(ctx, AUDIT_ID).nonConformities).toEqual({
      total: 4,
      byImpact: [
        { impact: 'bloquant', label: 'Bloquant', count: 2 },
        { impact: 'mineur', label: 'Mineur', count: 1 },
        { impact: null, label: 'Impact non précisé', count: 1 },
      ],
      quickWinLabel: '2 faciles à corriger',
    });
  });

  it('une seule non-conformité facile à corriger : libellé au singulier', async () => {
    const { ctx, repository } = await setup();
    review(repository, 'page-1', '1.1', { nonConformities: [nc()] });
    expect(getReportScreen(ctx, AUDIT_ID).nonConformities.quickWinLabel).toBe(
      '1 facile à corriger',
    );
  });

  it('critères de l’échantillon par statut, statuts absents omis ; audit à relire compris', async () => {
    const { ctx, finishExample } = await setup();
    expect(getReportScreen(ctx, AUDIT_ID).criteria).toEqual([{ status: 'not_tested', count: 106 }]);
    finishExample();
    expect(getReportScreen(ctx, AUDIT_ID).criteria).toEqual([
      { status: 'not_validated', count: 13 },
      { status: 'validated', count: 85 },
      { status: 'not_applicable', count: 8 },
    ]);
  });

  it('thématiques : ancre, décompte accordé, dépliées s’il y a un critère non conforme', async () => {
    const { ctx, finishExample } = await setup();
    finishExample();
    const { themes } = getReportScreen(ctx, AUDIT_ID);
    const summary = (number: number) => {
      const theme = themes.find((item) => item.number === number);
      return [theme?.anchor, theme?.countLabel, theme?.hasFailure];
    };
    expect(summary(1)).toEqual(['thematique-1', '3 non conformes, 6 conformes', true]);
    expect(summary(2)).toEqual(['thematique-2', '2 conformes', false]);
    expect(summary(5)).toEqual(['thematique-5', '8 non applicables', false]);
    expect(summary(10)?.[1]).toBe('1 non conforme, 13 conformes');
  });

  it('critères avec une description, un commentaire ou une image : détaillés ; les autres à part', async () => {
    const { ctx, repository } = await setup();
    review(repository, 'page-1', '1.1', { nonConformities: [nc()] });
    review(repository, 'page-1', '1.2', {});
    review(repository, 'page-1', '1.3', { comment: 'Voir le gabarit.' });
    review(repository, 'page-1', '3.1', {});
    repository.addAttachment({
      auditId: AUDIT_ID,
      pageId: 'page-1',
      criterion: '3.1',
      file: '3f2a1b0c-4d5e-4f60-8a7b-9c0d1e2f3a4b.png',
      mediaType: 'image/png',
      size: 1234,
      caption: 'Légende du plan.',
    });
    const page = getReportScreen(ctx, AUDIT_ID).failures[0];
    expect(page?.countLabel).toBe('4 critères non conformes');
    expect(page?.detailed.map((c) => c.criterion)).toEqual(['1.1', '1.3', '3.1']);
    expect(page?.undetailed.map((c) => c.criterion)).toEqual(['1.2']);
  });

  it('nombre de critères non conformes d’une page : singulier, aucun', async () => {
    const { ctx, repository } = await setup();
    review(repository, 'page-1', '1.1', {});
    expect(getReportScreen(ctx, AUDIT_ID).failures.map((page) => page.countLabel)).toEqual([
      '1 critère non conforme',
      'Aucun critère non conforme',
    ]);
  });
});
