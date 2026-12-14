import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, onTestFinished } from 'vitest';
import { createMemoryArtifactStore } from '../artifacts/index.ts';
import type { CriterionVerdict } from '../aggregate/index.ts';
import { loadRgaaReferential } from '../referential/index.ts';
import { reportInfoFixture, sampleAuditFixture } from './sample-audit.fixture.ts';
import {
  AuditStateError,
  REVIEW_LIMITS,
  ReviewConflictError,
  ReviewLimitError,
  UnknownAuditError,
  UnknownVerdictError,
  openSqliteAuditRepository,
  type AuditRepository,
  type NonConformity,
  type ReviewInput,
  type UserImpact,
} from './index.ts';

// Saisie de l'auditeur (spec 5.3, §4 et §5) : grille d'une page, écran d'un critère, enregistrement.

const referential = loadRgaaReferential('4.1.2');
const info = reportInfoFixture(referential);
const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
const OTHER_ID = '0b7e2a4c-8d1f-4e3a-b5c6-7d8e9f0a1b2c';
const DRAFT_ID = '1d2e3f4a-5b6c-4d7e-8f90-a1b2c3d4e5f6';
const NOW = '2026-12-14T09:00:00.000Z';

/** Horloge réglable. */
function clock(iso = NOW) {
  let current = new Date(iso);
  return { now: () => current, set: (next: string) => void (current = new Date(next)) };
}

/** Audit de fixture (4.3) enregistré « à relire », auditrice Camille. */
async function saveFixture(repository: AuditRepository, id = AUDIT_ID): Promise<void> {
  await repository.saveAudit({
    id,
    name: 'Médiathèque des Tilleuls',
    auditor: 'Camille',
    audit: sampleAuditFixture(referential),
    info,
    artifacts: createMemoryArtifactStore(),
  });
}

async function setup(time = clock()) {
  const repository = openSqliteAuditRepository(':memory:', { now: time.now });
  onTestFinished(() => repository.close());
  await saveFixture(repository);
  return { repository, time };
}

/** Verdict d'une page de la fixture, calculé sans la base. */
function fixtureVerdict(pageId: string, criterion: string): CriterionVerdict {
  const page = sampleAuditFixture(referential).pages.find((p) => p.id === pageId);
  if (page?.audit.ok !== true) throw new Error(`page ${pageId} non auditable`);
  const verdict = page.audit.aggregation.verdicts.find((v) => v.criterion === criterion);
  if (verdict === undefined) throw new Error(`critère ${criterion} absent`);
  return verdict;
}

const nc = (overrides: Partial<NonConformity> = {}): NonConformity => ({
  description: 'Logo sans alternative textuelle.',
  recommendation: 'Ajouter alt="Médiathèque des Tilleuls".',
  impact: 'majeur',
  quickWin: true,
  source: 'axe/image-alt',
  ...overrides,
});

const target = { auditId: AUDIT_ID, pageId: 'page-1', criterion: '1.1' };

const input = (overrides: Partial<ReviewInput> = {}): ReviewInput => ({
  ...target,
  revision: 0,
  status: 'NC',
  origin: 'manual',
  comment: null,
  nonConformities: [],
  ...overrides,
});

function criterionReview(repository: AuditRepository, pageId = 'page-1', criterion = '1.1') {
  const review = repository.getCriterionReview(AUDIT_ID, pageId, criterion);
  if (review === null) throw new Error('audit absent');
  return review;
}

function pageReview(repository: AuditRepository, pageId = 'page-1') {
  const review = repository.getPageReview(AUDIT_ID, pageId);
  if (review === null) throw new Error('audit absent');
  return review;
}

describe('getPageReview : grille d’une page (spec 5.3, §5.1)', () => {
  it('audit et page : nom, état, adresse finale, titre ; aucun critère décidé', async () => {
    const { repository } = await setup();
    const review = pageReview(repository);
    expect(review).toMatchObject({
      auditId: AUDIT_ID,
      auditName: 'Médiathèque des Tilleuls',
      auditStatus: 'review',
      page: {
        id: 'page-1',
        planned: { url: 'https://exemple.fr/', label: 'Accueil', type: 'accueil' },
        finalUrl: 'https://exemple.fr/',
        title: 'Accueil',
      },
      decidedCount: 0,
    });
    expect(pageReview(repository, 'page-3').page).toEqual({
      id: 'page-3',
      planned: { url: 'https://exemple.fr/contact?x=1', type: 'contact', group: 'blog' },
      finalUrl: 'https://exemple.fr/contact',
      title: null,
      // Depuis 5.4 : clés de l'instantané (preuves de la page).
      domRef: 'page-3/snapshot/dom.html',
      screenshotRef: 'page-3/snapshot/capture.png',
    });
  });

  it('106 critères dans l’ordre du référentiel, statuts proposés de la fixture', async () => {
    const { repository } = await setup();
    const rows = pageReview(repository).criteria;
    const page = sampleAuditFixture(referential).pages[0]?.audit;
    if (page?.ok !== true) throw new Error('page-1 auditable attendue');
    expect(rows.map((row) => row.criterion)).toEqual(referential.criteria.map((c) => c.id));
    expect(rows.map((row) => row.proposedStatus)).toEqual(
      page.aggregation.verdicts.map((v) => v.proposedStatus),
    );
  });

  it('constats comptés par niveau ; rien de décidé ni de saisi', async () => {
    const { repository } = await setup();
    const rows = new Map(pageReview(repository).criteria.map((row) => [row.criterion, row]));
    // `attachmentCount` : depuis 5.4.
    const empty = {
      finalStatus: null,
      nonConformityCount: 0,
      hasComment: false,
      attachmentCount: 0,
    };
    expect(rows.get('1.1')).toEqual({
      criterion: '1.1',
      proposedStatus: 'non_conforme',
      findings: { certain: 2, review: 0, ai: 0 },
      ...empty,
    });
    expect(rows.get('3.2')).toMatchObject({ findings: { certain: 0, review: 1, ai: 0 } });
    expect(rows.get('6.1')).toMatchObject({
      proposedStatus: 'a_verifier',
      findings: { certain: 0, review: 0, ai: 1 },
    });
    expect(rows.get('5.1')).toEqual({
      criterion: '5.1',
      proposedStatus: 'non_applicable',
      findings: { certain: 0, review: 0, ai: 0 },
      ...empty,
    });
    expect(rows.get('10.11')?.proposedStatus).toBe('non_evalue');
  });

  it('après saisie : statut final, non-conformités, commentaire, critères décidés', async () => {
    const { repository } = await setup();
    repository.saveReview(input({ nonConformities: [nc(), nc({ source: null })] }));
    repository.saveReview(
      input({ criterion: '3.2', status: null, comment: 'Contraste à mesurer à la main.' }),
    );
    repository.saveReview(input({ criterion: '5.1', status: 'NA' }));
    const review = pageReview(repository);
    const rows = new Map(review.criteria.map((row) => [row.criterion, row]));
    expect(rows.get('1.1')).toMatchObject({
      finalStatus: 'NC',
      nonConformityCount: 2,
      hasComment: false,
    });
    expect(rows.get('3.2')).toMatchObject({ finalStatus: null, hasComment: true });
    expect(rows.get('5.1')).toMatchObject({ finalStatus: 'NA', nonConformityCount: 0 });
    expect(review.decidedCount).toBe(2);
    // Les autres pages ne bougent pas.
    expect(pageReview(repository, 'page-3').decidedCount).toBe(0);
  });

  it('audit inconnu : null ; page inconnue, non auditable ou brouillon : UnknownVerdictError', async () => {
    const { repository } = await setup();
    repository.createDraft({
      id: DRAFT_ID,
      name: 'Brouillon',
      plan: { pages: [{ url: 'https://exemple.fr/' }] },
      useAi: false,
      info,
    });
    expect(repository.getPageReview(OTHER_ID, 'page-1')).toBeNull();
    expect(() => repository.getPageReview(AUDIT_ID, 'page-9')).toThrow(UnknownVerdictError);
    expect(() => repository.getPageReview(AUDIT_ID, 'page-2')).toThrow(UnknownVerdictError);
    expect(() => repository.getPageReview(DRAFT_ID, 'page-1')).toThrow(UnknownVerdictError);
  });
});

describe('getCriterionReview : écran d’un critère (spec 5.3, §5.1)', () => {
  it('verdict complet du moteur (constats et preuves), saisie vide, révision 0, journal vide', async () => {
    const { repository } = await setup();
    const review = criterionReview(repository);
    expect(review).toMatchObject({
      auditId: AUDIT_ID,
      auditName: 'Médiathèque des Tilleuls',
      auditStatus: 'review',
      page: { id: 'page-1', finalUrl: 'https://exemple.fr/', title: 'Accueil' },
      finalStatus: null,
      comment: null,
      nonConformities: [],
      revision: 0,
      updatedAt: null,
      decisions: [],
    });
    expect(review.verdict).toStrictEqual(fixtureVerdict('page-1', '1.1'));
  });

  it('verdict sans constat, détecteur en échec, « non applicable » proposé : tels quels', async () => {
    const { repository } = await setup();
    for (const criterion of ['10.11', '5.1', '8.2', '12.2']) {
      expect(criterionReview(repository, 'page-1', criterion).verdict).toStrictEqual(
        fixtureVerdict('page-1', criterion),
      );
    }
    expect(criterionReview(repository, 'page-3', '1.1').verdict).toStrictEqual(
      fixtureVerdict('page-3', '1.1'),
    );
  });

  it('journal du critère seulement, avec l’origine ; décision de recordDecision : manuelle', async () => {
    const { repository } = await setup();
    repository.recordDecision({ ...target, to: 'C', reason: 'Vérifié.' });
    repository.recordDecision({ ...target, criterion: '3.2', to: 'NC' });
    expect(criterionReview(repository).decisions).toEqual([
      {
        ...target,
        at: NOW,
        from: null,
        to: 'C',
        reason: 'Vérifié.',
        author: null,
        origin: 'manual',
      },
    ]);
    expect(criterionReview(repository).finalStatus).toBe('C');
  });

  it('audit inconnu : null ; critère « ? », hors référentiel, page non auditable : UnknownVerdictError', async () => {
    const { repository } = await setup();
    expect(repository.getCriterionReview(OTHER_ID, 'page-1', '1.1')).toBeNull();
    for (const [pageId, criterion] of [
      ['page-1', '?'],
      ['page-1', '14.1'],
      ['page-1', 'abc'],
      ['page-2', '1.1'],
      ['page-9', '1.1'],
    ] as const) {
      expect(() => repository.getCriterionReview(AUDIT_ID, pageId, criterion)).toThrow(
        UnknownVerdictError,
      );
    }
  });
});

describe('saveReview : enregistrement d’un critère (spec 5.3, §5.2)', () => {
  it('premier enregistrement : statut, décision (auteur = auditrice, origine, motif), saisie, révision 1', async () => {
    const { repository } = await setup();
    const saved = repository.saveReview(
      input({
        origin: 'proposal',
        reason: 'Proposition confirmée.',
        comment: 'Deux images concernées.',
        nonConformities: [
          nc(),
          nc({ description: 'Seconde image.', impact: null, quickWin: false }),
        ],
      }),
    );
    const decision = {
      ...target,
      at: NOW,
      from: null,
      to: 'NC',
      reason: 'Proposition confirmée.',
      author: 'Camille',
      origin: 'proposal',
    };
    expect(saved).toEqual({ revision: 1, decision });
    expect(criterionReview(repository)).toMatchObject({
      finalStatus: 'NC',
      comment: 'Deux images concernées.',
      nonConformities: [nc(), nc({ description: 'Seconde image.', impact: null, quickWin: false })],
      revision: 1,
      updatedAt: NOW,
      decisions: [decision],
    });
    expect(repository.listDecisions(AUDIT_ID)).toEqual([decision]);
    expect(repository.getAudit(AUDIT_ID)?.pages[0]?.finalStatuses).toEqual({
      '1.1': { status: 'NC', at: NOW },
    });
    expect(repository.listAudits()[0]?.decidedCount).toBe(1);
  });

  it('statut inchangé : aucune décision, saisie et révision mises à jour, date du statut gardée', async () => {
    const { repository, time } = await setup();
    repository.saveReview(input());
    time.set('2026-12-14T09:30:00.000Z');
    const saved = repository.saveReview(input({ revision: 1, comment: 'Ajout d’un commentaire.' }));
    expect(saved).toEqual({ revision: 2, decision: null });
    expect(criterionReview(repository)).toMatchObject({
      comment: 'Ajout d’un commentaire.',
      revision: 2,
      updatedAt: '2026-12-14T09:30:00.000Z',
    });
    expect(repository.listDecisions(AUDIT_ID)).toHaveLength(1);
    expect(repository.getAudit(AUDIT_ID)?.pages[0]?.finalStatuses).toEqual({
      '1.1': { status: 'NC', at: NOW },
    });
  });

  it('enregistrement sans aucun changement : accepté, révision incrémentée, aucune décision', async () => {
    const { repository } = await setup();
    expect(repository.saveReview(input({ status: null }))).toEqual({
      revision: 1,
      decision: null,
    });
    expect(repository.listDecisions(AUDIT_ID)).toEqual([]);
    expect(criterionReview(repository).finalStatus).toBeNull();
  });

  it('non-conformités remplacées par la liste reçue, dans son ordre ; liste vide : toutes retirées', async () => {
    const { repository } = await setup();
    const [a, b, c] = ['A', 'B', 'C'].map((description) => nc({ description }));
    repository.saveReview(input({ nonConformities: [a!, b!, c!] }));
    repository.saveReview(input({ revision: 1, nonConformities: [c!, a!] }));
    expect(criterionReview(repository).nonConformities).toEqual([c, a]);
    repository.saveReview(input({ revision: 2, comment: 'Plus rien.', nonConformities: [] }));
    expect(criterionReview(repository)).toMatchObject({
      nonConformities: [],
      comment: 'Plus rien.',
    });
  });

  it('retour à « non testé » : décision NC → null, non-conformités reçues gardées', async () => {
    const { repository } = await setup();
    repository.saveReview(input({ nonConformities: [nc()] }));
    const saved = repository.saveReview(
      input({ revision: 1, status: null, nonConformities: [nc()] }),
    );
    expect(saved.decision).toMatchObject({ from: 'NC', to: null, origin: 'manual' });
    expect(criterionReview(repository)).toMatchObject({
      finalStatus: null,
      nonConformities: [nc()],
    });
    expect(repository.getAudit(AUDIT_ID)?.pages[0]?.finalStatuses).toEqual({});
  });

  it('révision dépassée : ReviewConflictError (révision actuelle), rien d’écrit', async () => {
    const { repository } = await setup();
    repository.saveReview(input({ comment: 'Premier onglet.' }));
    let error: unknown;
    try {
      repository.saveReview(input({ status: 'C', comment: 'Second onglet.' }));
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ReviewConflictError);
    expect((error as ReviewConflictError).currentRevision).toBe(1);
    expect(criterionReview(repository)).toMatchObject({
      finalStatus: 'NC',
      comment: 'Premier onglet.',
      revision: 1,
    });
    expect(repository.listDecisions(AUDIT_ID)).toHaveLength(1);
    // Une révision venue du futur est aussi un écart.
    expect(() => repository.saveReview(input({ revision: 5 }))).toThrow(ReviewConflictError);
  });

  it('audit qui n’est pas « à relire » : AuditStateError ; audit inconnu : UnknownAuditError', async () => {
    const { repository } = await setup();
    repository.createDraft({
      id: DRAFT_ID,
      name: 'Brouillon',
      plan: { pages: [{ url: 'https://exemple.fr/' }] },
      useAi: false,
      info,
    });
    expect(() => repository.saveReview(input({ auditId: DRAFT_ID }))).toThrow(AuditStateError);
    expect(() => repository.saveReview(input({ auditId: DRAFT_ID }))).toThrow(/saisir/);
    expect(() => repository.saveReview(input({ auditId: OTHER_ID }))).toThrow(UnknownAuditError);
  });

  it.each([
    ['page non auditable', { pageId: 'page-2' }],
    ['page inconnue', { pageId: 'page-9' }],
    ['critère « ? »', { criterion: '?' }],
    ['critère hors référentiel', { criterion: '14.1' }],
  ])('%s : UnknownVerdictError, rien d’écrit', async (_, change) => {
    const { repository } = await setup();
    expect(() => repository.saveReview(input(change))).toThrow(UnknownVerdictError);
    expect(repository.listDecisions(AUDIT_ID)).toEqual([]);
  });

  it.each([
    ['commentaire trop long', { comment: 'c'.repeat(REVIEW_LIMITS.comment + 1) }],
    ['description vide', { nonConformities: [nc({ description: '' })] }],
    ['description faite d’espaces', { nonConformities: [nc({ description: '   ' })] }],
    [
      'description trop longue',
      { nonConformities: [nc({ description: 'd'.repeat(REVIEW_LIMITS.description + 1) })] },
    ],
    [
      'recommandation trop longue',
      { nonConformities: [nc({ recommendation: 'r'.repeat(REVIEW_LIMITS.recommendation + 1) })] },
    ],
    ['impact inconnu', { nonConformities: [nc({ impact: 'grave' as UserImpact })] }],
    [
      'trop de non-conformités',
      { nonConformities: Array.from({ length: REVIEW_LIMITS.nonConformities + 1 }, () => nc()) },
    ],
  ])('%s : ReviewLimitError, rien d’écrit', async (_, change) => {
    const { repository } = await setup();
    expect(() => repository.saveReview(input(change))).toThrow(ReviewLimitError);
    expect(criterionReview(repository)).toMatchObject({
      finalStatus: null,
      nonConformities: [],
      revision: 0,
    });
    expect(repository.listDecisions(AUDIT_ID)).toEqual([]);
  });

  it('aux limites exactes : accepté', async () => {
    const { repository } = await setup();
    const many = Array.from({ length: REVIEW_LIMITS.nonConformities }, () =>
      nc({
        description: 'd'.repeat(REVIEW_LIMITS.description),
        recommendation: 'r'.repeat(REVIEW_LIMITS.recommendation),
      }),
    );
    repository.saveReview(
      input({ comment: 'c'.repeat(REVIEW_LIMITS.comment), nonConformities: many }),
    );
    expect(criterionReview(repository).nonConformities).toHaveLength(REVIEW_LIMITS.nonConformities);
  });

  it('motif coupé à 2 000 caractères, « … » compris (comme recordDecision)', async () => {
    const { repository } = await setup();
    const saved = repository.saveReview(input({ reason: 'm'.repeat(2500) }));
    expect(saved.decision?.reason).toBe(`${'m'.repeat(1999)}…`);
  });

  it('audit sans auditeur : décision sans auteur', async () => {
    const repository = openSqliteAuditRepository(':memory:', { now: clock().now });
    onTestFinished(() => repository.close());
    await repository.saveAudit({
      id: AUDIT_ID,
      audit: sampleAuditFixture(referential),
      info,
      artifacts: createMemoryArtifactStore(),
    });
    expect(repository.saveReview(input()).decision?.author).toBeNull();
  });

  it('saisie propre à une page, un critère et un audit', async () => {
    const { repository } = await setup();
    await saveFixture(repository, OTHER_ID);
    repository.saveReview(input({ comment: 'Page 1.', nonConformities: [nc()] }));
    expect(criterionReview(repository, 'page-3', '1.1')).toMatchObject({
      finalStatus: null,
      comment: null,
      nonConformities: [],
      revision: 0,
    });
    expect(criterionReview(repository, 'page-1', '1.2').revision).toBe(0);
    expect(repository.getCriterionReview(OTHER_ID, 'page-1', '1.1')).toMatchObject({
      finalStatus: null,
      comment: null,
      nonConformities: [],
      decisions: [],
    });
  });
});

describe('saveReview : garanties de la base (spec 5.3, §4)', () => {
  async function fileSetup() {
    const dir = await mkdtemp(join(tmpdir(), 'a11y-review-'));
    onTestFinished(() => rm(dir, { recursive: true, force: true }));
    const file = join(dir, 'audits.db');
    const repository = openSqliteAuditRepository(file, { now: clock().now });
    onTestFinished(() => repository.close());
    await saveFixture(repository);
    const db = new DatabaseSync(file);
    onTestFinished(() => db.close());
    return { repository, db };
  }

  it('échec en cours d’écriture : transaction annulée (ni décision, ni statut, ni commentaire)', async () => {
    const { repository, db } = await fileSetup();
    db.exec(
      "CREATE TRIGGER block_nc BEFORE INSERT ON non_conformity BEGIN SELECT RAISE(ABORT, 'bloqué'); END",
    );
    expect(() =>
      repository.saveReview(input({ comment: 'Perdu.', nonConformities: [nc()] })),
    ).toThrow(/bloqué/);
    expect(criterionReview(repository)).toMatchObject({
      finalStatus: null,
      comment: null,
      revision: 0,
      decisions: [],
    });
  });

  it.each([
    ["UPDATE non_conformity SET impact = 'grave'"],
    ['UPDATE non_conformity SET quick_win = 2'],
  ])('valeur hors énumération refusée (CHECK) : %s', async (sql) => {
    const { repository, db } = await fileSetup();
    repository.saveReview(input({ nonConformities: [nc()] }));
    expect(() => db.exec(sql)).toThrow();
  });

  it('origine de décision hors liste refusée à l’insertion (le journal ne se modifie pas)', async () => {
    const { repository, db } = await fileSetup();
    repository.saveReview(input());
    const insert = (origin: string) =>
      db.exec(
        `INSERT INTO decision (verdict_rowid, at, from_status, to_status, origin)
         SELECT verdict_rowid, at, to_status, NULL, '${origin}' FROM decision LIMIT 1`,
      );
    expect(() => insert('ia')).toThrow();
    insert('manual');
    expect(db.prepare('SELECT count(*) AS n FROM decision').get()).toEqual({ n: 2 });
  });

  it('journal toujours en ajout seul après une saisie', async () => {
    const { repository, db } = await fileSetup();
    repository.saveReview(input());
    expect(() => db.exec("UPDATE decision SET origin = 'manual'")).toThrow();
    expect(() => db.exec('DELETE FROM decision')).toThrow();
  });
});
