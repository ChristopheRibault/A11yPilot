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
      auditor: 'Camille',
      auditHref: `/audits/${AUDIT_ID}`,
      statusLabel: 'À relire',
      finishedLabel: null,
      referentialLabel: 'RGAA 4.1.2',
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
      statusLabel: 'Terminé',
      finishedLabel: '14 décembre 2026 à 18:00',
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
      'Échantillon incomplet : 1 page n’a pas pu être auditée (page-2). Elle n’entre pas dans le taux.',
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
        title: 'Accueil',
        typeLabel: 'Accueil',
        url: 'https://exemple.fr/',
        rateLabel: '—',
      },
      {
        id: 'page-2',
        title: 'Absente',
        typeLabel: null,
        url: 'https://exemple.fr/absente',
        rateLabel: 'Non auditée',
      },
      {
        id: 'page-3',
        title: 'https://exemple.fr/contact?x=1',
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
      failedPages: ['page-1', 'page-3'],
    });
    expect(rows.get('1.2')).toMatchObject({ statusLabel: 'Non conforme', failedPages: ['page-1'] });
    expect(rows.get('10.1')).toMatchObject({ failedPages: ['page-3'] });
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
    expect(failures.map((page) => [page.id, page.title, page.url])).toEqual([
      ['page-1', 'Accueil', 'https://exemple.fr/'],
      ['page-3', 'https://exemple.fr/contact?x=1', 'https://exemple.fr/contact?x=1'],
    ]);
    expect(failures.map((page) => page.criteria.map((c) => c.criterion))).toEqual([
      [...RATE_EXAMPLE_FAILED['page-1']],
      [...RATE_EXAMPLE_FAILED['page-3']],
    ]);
    const [first] = failures[1]?.criteria ?? [];
    expect(first).toEqual({
      criterion: '1.1',
      title: plainText(referential.criteria[0]?.title ?? ''),
      nonConformities: [],
      comment: null,
      images: [],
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
    const criterion = getReportScreen(ctx, AUDIT_ID).failures[0]?.criteria[0];
    expect(criterion).toMatchObject({
      criterion: '1.1',
      nonConformities: [
        {
          description: 'Logo sans alternative textuelle.',
          recommendation: 'Ajouter alt="Médiathèque des Tilleuls".',
          impactLabel: 'Bloquant',
          quickWin: true,
        },
        { description: 'Bandeau', recommendation: null, impactLabel: null, quickWin: false },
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
      expect.objectContaining({ id: 'page-1', criteria: [] }),
      expect.objectContaining({ id: 'page-3', criteria: [] }),
    ]);
  });
});
