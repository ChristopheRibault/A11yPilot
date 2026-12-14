import {
  createMemoryArtifactStore,
  loadRgaaReferential,
  openSqliteAuditRepository,
  PROPOSED_STATUSES,
  type AuditRepository,
  type AuditStatus,
  type PageAggregation,
  type ProposedStatus,
  type SampleAudit,
} from '@a11y-auditor/core/store';
import { reportInfoFixture, sampleAuditFixture } from '@a11y-auditor/core/testing/unit';
import { describe, expect, it, onTestFinished } from 'vitest';
import { testContext } from '../testing.ts';
import {
  AuditNotFoundError,
  PAGE_TYPE_LABELS,
  auditListSummary,
  getAuditOverview,
  listAudits,
  type StatusCount,
} from './audits.ts';

const referential = loadRgaaReferential('4.1.2');
const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
const OTHER_ID = '0b7e2a4c-8d1f-4e3a-b5c6-7d8e9f0a1b2c';

/** Base en mémoire dont l'horloge se règle entre deux enregistrements. */
function setup() {
  let current = new Date('2026-12-10T12:00:00.000Z');
  const repository: AuditRepository = openSqliteAuditRepository(':memory:', {
    now: () => current,
  });
  onTestFinished(() => repository.close());
  const ctx = testContext(repository);
  const save = (
    options: {
      id?: string;
      name?: string;
      audit?: SampleAudit;
      ai?: boolean;
    } = {},
  ) => {
    const info = reportInfoFixture(referential);
    return repository.saveAudit({
      id: options.id ?? AUDIT_ID,
      ...(options.name === undefined ? {} : { name: options.name }),
      audit: options.audit ?? sampleAuditFixture(referential),
      info: options.ai === false ? { ...info, ai: null } : info,
      artifacts: createMemoryArtifactStore(),
    });
  };
  const setNow = (iso: string) => void (current = new Date(iso));
  return { ctx, repository, save, setNow };
}

/** Décompte attendu, calculé sur la fixture elle-même (indépendamment de la base). */
function tally(statuses: readonly ProposedStatus[]): Omit<StatusCount, 'label'>[] {
  return PROPOSED_STATUSES.map((status) => ({
    status,
    count: statuses.filter((s) => s === status).length,
  }));
}

/** Propositions sans leur libellé (vérifié à part). */
const counts = (proposals: readonly StatusCount[]) =>
  proposals.map(({ status, count }) => ({ status, count }));

function pageAggregation(audit: SampleAudit, pageId: string): PageAggregation {
  const page = audit.pages.find((p) => p.id === pageId);
  if (page?.audit.ok !== true) throw new Error(`page ${pageId} non auditable`);
  return page.audit.aggregation;
}

describe('listAudits (spec 5.1, §6.1)', () => {
  it('base vide : liste vide', () => {
    expect(listAudits(setup().ctx)).toEqual([]);
  });

  it('un audit nommé : titre, lien, date locale, pages, avancement, état', async () => {
    const { ctx, save } = setup();
    await save({ name: 'Essai' });
    expect(listAudits(ctx)).toEqual([
      {
        id: AUDIT_ID,
        title: 'Essai',
        href: `/audits/${AUDIT_ID}`,
        dateLabel: '10 décembre 2026 à 13:00',
        // Spec UI.1, §5.1 : état, auditeur, niveau ; libellés courts des pages et de l'avancement.
        status: 'review',
        auditor: null,
        pagesLabel: '3 pages, 1 non auditable',
        progress: { decided: 0, total: 212, label: '0 / 212 critères' },
        statusLabel: 'À relire',
        // Étape 5.5 : taux d'un audit terminé seulement.
        rateLabel: '—',
        levelLabel: null,
      },
    ]);
  });

  it('audit sans nom : « Audit du <date> » ; du plus récent au plus ancien', async () => {
    const { ctx, save, setNow } = setup();
    await save({ name: 'Essai' });
    setNow('2026-12-11T09:30:00.000Z');
    await save({ id: OTHER_ID });
    const items = listAudits(ctx);
    expect(items.map((item) => item.id)).toEqual([OTHER_ID, AUDIT_ID]);
    expect(items[0]).toMatchObject({
      title: 'Audit du 11 décembre 2026',
      dateLabel: '11 décembre 2026 à 10:30',
    });
  });

  it('avancement : libellé court, après des décisions (spec UI.1, §5.1)', async () => {
    const { ctx, repository, save } = setup();
    await save();
    const decide = (criterion: '1.1' | '1.2') =>
      repository.recordDecision({ auditId: AUDIT_ID, pageId: 'page-1', criterion, to: 'C' });
    decide('1.1');
    expect(listAudits(ctx)[0]?.progress).toEqual({
      decided: 1,
      total: 212,
      label: '1 / 212 critères',
    });
    decide('1.2');
    expect(listAudits(ctx)[0]?.progress.label).toBe('2 / 212 critères');
  });

  it('pages : toutes auditées, une seule page', async () => {
    const { ctx, save } = setup();
    const two = sampleAuditFixture(referential);
    two.pages.splice(1, 1);
    two.plan.pages.splice(1, 1);
    await save({ audit: two });
    const one = sampleAuditFixture(referential);
    one.pages.splice(1, 2);
    one.plan.pages.splice(1, 2);
    await save({ id: OTHER_ID, audit: one });
    const labels = Object.fromEntries(listAudits(ctx).map((item) => [item.id, item.pagesLabel]));
    expect(labels).toEqual({ [AUDIT_ID]: '2 pages', [OTHER_ID]: '1 page' });
  });

  it('pages : plusieurs pages non auditables', async () => {
    const { ctx, save } = setup();
    const audit = sampleAuditFixture(referential);
    const failed = audit.pages[1];
    if (failed === undefined) throw new Error('fixture inattendue');
    const copy = structuredClone(failed);
    copy.id = 'page-4';
    copy.planned.url = 'https://exemple.fr/autre-absente';
    audit.pages.push(copy);
    audit.plan.pages.push(copy.planned);
    await save({ audit });
    expect(listAudits(ctx)[0]?.pagesLabel).toBe('4 pages, 2 non auditables');
  });
});

describe('auditListSummary (spec UI.1, §5.1)', () => {
  const NBSP = '\u00a0';
  const items = (...statuses: AuditStatus[]) => statuses.map((status) => ({ status }));

  it('liste vide : pas de phrase', () => {
    expect(auditListSummary([])).toBeNull();
  });

  it('un audit : singulier', () => {
    expect(auditListSummary(items('review'))).toBe(`1 audit${NBSP}: 1 à relire.`);
  });

  it('états dans l’ordre en cours, interrompu, à relire, terminé, brouillon ; absents omis', () => {
    expect(auditListSummary(items('draft', 'done', 'review', 'draft', 'review'))).toBe(
      `5 audits${NBSP}: 2 à relire, 1 terminé, 2 brouillons.`,
    );
    expect(auditListSummary(items('draft', 'interrupted', 'running'))).toBe(
      `3 audits${NBSP}: 1 en cours, 1 interrompu, 1 brouillon.`,
    );
  });

  it('accords au pluriel', () => {
    expect(
      auditListSummary(items('running', 'running', 'interrupted', 'interrupted', 'done', 'done')),
    ).toBe(`6 audits${NBSP}: 2 en cours, 2 interrompus, 2 terminés.`);
  });
});

describe('getAuditOverview (spec 5.1, §6.2)', () => {
  it('informations de l’audit', async () => {
    const { ctx, save } = setup();
    await save({ name: 'Essai' });
    expect(getAuditOverview(ctx, AUDIT_ID)).toMatchObject({
      id: AUDIT_ID,
      title: 'Essai',
      dateLabel: '10 décembre 2026 à 13:00',
      rgaaVersion: '4.1.2',
      engineLabel: '@a11y-auditor/core 0.0.0',
      aiLabel: 'fake mini, 0,0123 $ dépensés sur 1 $',
      warnings: ['Avertissement de l’échantillon'],
      progress: { decided: 0, total: 212, label: '0 critère décidé sur 212' },
    });
  });

  it('IA non utilisée ; titre par défaut', async () => {
    const { ctx, save } = setup();
    await save({ ai: false });
    expect(getAuditOverview(ctx, AUDIT_ID)).toMatchObject({
      title: 'Audit du 10 décembre 2026',
      aiLabel: 'Non utilisée',
    });
  });

  it('propositions de l’échantillon : les cinq statuts dans l’ordre, avec leur libellé', async () => {
    const { ctx, save } = setup();
    const audit = sampleAuditFixture(referential);
    await save({ audit });
    const proposals = getAuditOverview(ctx, AUDIT_ID).proposals;
    expect(counts(proposals)).toEqual(
      tally(audit.aggregation.verdicts.map((verdict) => verdict.proposedStatus)),
    );
    expect(proposals.map((p) => p.label)).toEqual([
      'Non conforme',
      'À vérifier',
      'Aucun problème détecté',
      'Non applicable',
      'Non évalué',
    ]);
    expect(proposals.reduce((sum, p) => sum + p.count, 0)).toBe(106);
  });

  it('pages : titre, type, ensemble, adresse ; propositions par page ; raison d’échec', async () => {
    const { ctx, save } = setup();
    const audit = sampleAuditFixture(referential);
    await save({ audit });
    const statusesOf = (pageId: string) =>
      pageAggregation(audit, pageId).verdicts.map((verdict) => verdict.proposedStatus);
    const pages = getAuditOverview(ctx, AUDIT_ID).pages.map((page) =>
      page.auditable ? { ...page, proposals: counts(page.proposals) } : page,
    );
    expect(pages).toEqual([
      {
        id: 'page-1',
        title: 'Accueil',
        url: 'https://exemple.fr/',
        typeLabel: 'Accueil',
        group: null,
        auditable: true,
        proposals: tally(statusesOf('page-1')),
        decidedLabel: '0 critère décidé sur 106',
        reviewHref: `/audits/${AUDIT_ID}/pages/page-1`,
      },
      {
        id: 'page-2',
        title: 'Absente',
        url: 'https://exemple.fr/absente',
        typeLabel: null,
        group: null,
        auditable: false,
        failure: 'Réponse HTTP 404.',
      },
      {
        id: 'page-3',
        title: 'https://exemple.fr/contact?x=1',
        url: 'https://exemple.fr/contact?x=1',
        typeLabel: 'Contact',
        group: 'blog',
        auditable: true,
        proposals: tally(statusesOf('page-3')),
        decidedLabel: '0 critère décidé sur 106',
        reviewHref: `/audits/${AUDIT_ID}/pages/page-3`,
      },
    ]);
  });

  it('critères décidés par page (spec 5.3, §6.1)', async () => {
    const { ctx, repository, save } = setup();
    await save();
    repository.recordDecision({ auditId: AUDIT_ID, pageId: 'page-1', criterion: '1.1', to: 'C' });
    repository.recordDecision({ auditId: AUDIT_ID, pageId: 'page-1', criterion: '1.2', to: 'NA' });
    repository.recordDecision({ auditId: AUDIT_ID, pageId: 'page-3', criterion: '1.1', to: 'NC' });
    const pages = getAuditOverview(ctx, AUDIT_ID).pages;
    expect(pages[0]).toMatchObject({ decidedLabel: '2 critères décidés sur 106' });
    expect(pages[2]).toMatchObject({ decidedLabel: '1 critère décidé sur 106' });
    expect(pages[1]).not.toHaveProperty('reviewHref');
  });

  it('le libellé l’emporte sur le titre du document', async () => {
    const { ctx, save } = setup();
    const audit = sampleAuditFixture(referential);
    const page = audit.pages[0];
    if (page?.audit.ok !== true) throw new Error('fixture inattendue');
    page.audit.snapshot.title = 'Bienvenue';
    await save({ audit });
    expect(getAuditOverview(ctx, AUDIT_ID).pages[0]?.title).toBe('Accueil');
  });

  it('page sans libellé : titre du document', async () => {
    const { ctx, save } = setup();
    const audit = sampleAuditFixture(referential);
    const page = audit.pages[0];
    if (page?.audit.ok !== true) throw new Error('fixture inattendue');
    delete page.planned.label;
    delete audit.plan.pages[0]?.label;
    page.audit.snapshot.title = 'Bienvenue';
    await save({ audit });
    expect(getAuditOverview(ctx, AUDIT_ID).pages[0]?.title).toBe('Bienvenue');
  });

  it('audit inconnu : AuditNotFoundError', () => {
    const { ctx } = setup();
    expect(() => getAuditOverview(ctx, OTHER_ID)).toThrow(AuditNotFoundError);
  });
});

describe('PAGE_TYPE_LABELS', () => {
  it('un libellé par type de page du plan', () => {
    expect(PAGE_TYPE_LABELS).toEqual({
      accueil: 'Accueil',
      contact: 'Contact',
      'mentions-legales': 'Mentions légales',
      accessibilite: 'Accessibilité',
      'plan-du-site': 'Plan du site',
      aide: 'Aide',
      authentification: 'Authentification',
      autre: 'Autre',
    });
  });
});
