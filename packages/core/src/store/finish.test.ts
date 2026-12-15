import { describe, expect, it, onTestFinished } from 'vitest';
import { createMemoryArtifactStore } from '../artifacts/index.ts';
import { loadRgaaReferential } from '../referential/index.ts';
import {
  reportInfoFixture,
  sampleAuditFixture,
  sampleAuditSubset,
} from './sample-audit.fixture.ts';
import {
  AuditIncompleteError,
  AuditStateError,
  UnknownAuditError,
  openSqliteAuditRepository,
  type AuditRepository,
  type FinalStatus,
  type NonConformity,
} from './index.ts';

// Fin d'audit et rapport de l'auditeur (spec 5.5, §4).

const referential = loadRgaaReferential('4.1.2');
const info = reportInfoFixture(referential);
const CRITERIA = referential.criteria.map((criterion) => criterion.id);
const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
const FAILED_ID = '3c4d5e6f-7081-4923-8b4c-5d6e7f809102';
const DRAFT_ID = '1d2e3f4a-5b6c-4d7e-8f90-a1b2c3d4e5f6';
const NOW = '2026-12-14T09:00:00.000Z';
const LATER = '2026-12-14T17:00:00.000Z';
/** Pages auditables de la fixture (page-2 : non auditable). */
const AUDITED = ['page-1', 'page-3'];

function clock(iso = NOW) {
  let current = new Date(iso);
  return { now: () => current, set: (next: string) => void (current = new Date(next)) };
}

/** Audit de fixture (4.3) « à relire » : page-1 et page-3 auditées, page-2 non auditable. */
async function setup(time = clock()) {
  const repository = openSqliteAuditRepository(':memory:', { now: time.now });
  onTestFinished(() => repository.close());
  await repository.saveAudit({
    id: AUDIT_ID,
    name: 'Médiathèque des Tilleuls',
    auditor: 'Camille',
    audit: sampleAuditFixture(referential),
    info,
    artifacts: createMemoryArtifactStore(),
  });
  return { repository, time };
}

/** Décide tous les critères des pages auditées (journal de la CLI), sauf `skip` (`page/critère`). */
function decideAll(
  repository: AuditRepository,
  status: FinalStatus = 'C',
  skip: readonly string[] = [],
): void {
  for (const pageId of AUDITED) {
    for (const criterion of CRITERIA) {
      if (skip.includes(`${pageId}/${criterion}`)) continue;
      repository.recordDecision({ auditId: AUDIT_ID, pageId, criterion, to: status });
    }
  }
}

const nc: NonConformity = {
  description: 'Logo sans alternative textuelle.',
  recommendation: 'Ajouter alt="Médiathèque des Tilleuls".',
  impact: 'majeur',
  quickWin: true,
  source: 'axe/image-alt',
};

function statusOf(repository: AuditRepository, auditId = AUDIT_ID) {
  return repository.listAudits().find((summary) => summary.id === auditId);
}

describe('finishAudit : fin d’audit (spec 5.5, §4.1 et §4.3)', () => {
  it('rien de décidé : refus, critères non testés par page auditée ; audit inchangé', async () => {
    const { repository } = await setup();
    expect(() => repository.finishAudit(AUDIT_ID)).toThrow(AuditIncompleteError);
    try {
      repository.finishAudit(AUDIT_ID);
    } catch (error) {
      expect(error).toMatchObject({
        notTested: 212,
        pages: [
          { id: 'page-1', notTested: 106 },
          { id: 'page-3', notTested: 106 },
        ],
      });
      expect((error as Error).message).toBe(
        `Impossible de terminer l'audit ${AUDIT_ID} : 212 critères non testés.`,
      );
    }
    expect(statusOf(repository)).toMatchObject({ status: 'review', finishedAt: null });
  });

  it('un seul critère non testé : refus qui le compte sur sa page', async () => {
    const { repository } = await setup();
    decideAll(repository, 'C', ['page-3/13.12']);
    expect(() => repository.finishAudit(AUDIT_ID)).toThrow(
      expect.objectContaining({
        name: 'AuditIncompleteError',
        notTested: 1,
        pages: [
          { id: 'page-1', notTested: 0 },
          { id: 'page-3', notTested: 1 },
        ],
      }),
    );
    expect(statusOf(repository)?.status).toBe('review');
  });

  it('tout décidé (journal de la CLI et saisie) : audit terminé, date de fin ; page non auditable sans effet', async () => {
    const time = clock();
    const { repository } = await setup(time);
    decideAll(repository, 'NA', ['page-1/1.1']);
    repository.saveReview({
      auditId: AUDIT_ID,
      pageId: 'page-1',
      criterion: '1.1',
      revision: 0,
      status: 'NC',
      origin: 'manual',
      comment: null,
      nonConformities: [nc],
    });
    time.set(LATER);
    const summary = repository.finishAudit(AUDIT_ID);
    expect(summary).toMatchObject({
      id: AUDIT_ID,
      status: 'done',
      finishedAt: LATER,
      decidedCount: 212,
      verdictCount: 212,
    });
    expect(statusOf(repository)).toEqual(summary);
    expect(repository.getAudit(AUDIT_ID)).toMatchObject({ status: 'done', finishedAt: LATER });
  });

  it('audit déjà terminé, brouillon : AuditStateError ; audit inconnu : UnknownAuditError', async () => {
    const { repository } = await setup();
    decideAll(repository);
    repository.finishAudit(AUDIT_ID);
    expect(() => repository.finishAudit(AUDIT_ID)).toThrow(AuditStateError);
    repository.createDraft({
      id: DRAFT_ID,
      name: 'Jardin botanique',
      plan: { pages: [{ url: 'https://exemple.fr/jardin' }] },
      useAi: false,
      info,
    });
    expect(() => repository.finishAudit(DRAFT_ID)).toThrow(AuditStateError);
    expect(() => repository.finishAudit('00000000-0000-4000-8000-000000000000')).toThrow(
      UnknownAuditError,
    );
  });

  it('aucune page auditée : refus (rien à terminer)', async () => {
    const { repository } = await setup();
    await repository.saveAudit({
      id: FAILED_ID,
      name: 'Office de tourisme',
      audit: sampleAuditSubset(referential, ['page-2']),
      info,
      artifacts: createMemoryArtifactStore(),
    });
    expect(() => repository.finishAudit(FAILED_ID)).toThrow(
      expect.objectContaining({ name: 'AuditIncompleteError', notTested: 0, pages: [] }),
    );
    expect(() => repository.finishAudit(FAILED_ID)).toThrow(
      `Impossible de terminer l'audit ${FAILED_ID} : aucune page auditée.`,
    );
    expect(statusOf(repository, FAILED_ID)?.status).toBe('review');
  });

  it('audit terminé : saisie et images refusées ; acceptées après reprise de la relecture', async () => {
    const { repository } = await setup();
    decideAll(repository);
    repository.finishAudit(AUDIT_ID);
    const review = {
      auditId: AUDIT_ID,
      pageId: 'page-1',
      criterion: '1.1',
      revision: 0,
      status: 'NC' as const,
      origin: 'manual' as const,
      comment: null,
      nonConformities: [],
    };
    const image = {
      auditId: AUDIT_ID,
      pageId: 'page-1',
      criterion: '1.1',
      file: '3f2a1b0c-4d5e-4f60-8a7b-9c0d1e2f3a4b.png',
      mediaType: 'image/png' as const,
      size: 1234,
      caption: 'Logo du bandeau.',
    };
    expect(() => repository.saveReview(review)).toThrow(AuditStateError);
    expect(() => repository.addAttachment(image)).toThrow(AuditStateError);
    repository.reopenAudit(AUDIT_ID);
    expect(repository.saveReview(review).revision).toBe(1);
    expect(repository.addAttachment(image).caption).toBe('Logo du bandeau.');
  });
});

describe('reopenAudit : reprise de la relecture (spec 5.5, §4.1)', () => {
  it('audit terminé → à relire, date de fin effacée, statuts finaux gardés', async () => {
    const { repository } = await setup();
    decideAll(repository);
    repository.finishAudit(AUDIT_ID);
    const summary = repository.reopenAudit(AUDIT_ID);
    expect(summary).toMatchObject({ status: 'review', finishedAt: null, decidedCount: 212 });
    expect(repository.getAudit(AUDIT_ID)).toMatchObject({ status: 'review', finishedAt: null });
  });

  it('nouvelle fin d’audit après reprise : nouvelle date', async () => {
    const time = clock();
    const { repository } = await setup(time);
    decideAll(repository);
    repository.finishAudit(AUDIT_ID);
    repository.reopenAudit(AUDIT_ID);
    time.set(LATER);
    expect(repository.finishAudit(AUDIT_ID).finishedAt).toBe(LATER);
  });

  it('audit à relire : AuditStateError ; audit inconnu : UnknownAuditError', async () => {
    const { repository } = await setup();
    expect(() => repository.reopenAudit(AUDIT_ID)).toThrow(AuditStateError);
    expect(() => repository.reopenAudit('00000000-0000-4000-8000-000000000000')).toThrow(
      UnknownAuditError,
    );
  });
});

describe('getAuditReport : rapport de l’auditeur (spec 5.5, §4.3)', () => {
  it('audit inconnu : null', async () => {
    const { repository } = await setup();
    expect(repository.getAuditReport('00000000-0000-4000-8000-000000000000')).toBeNull();
  });

  it('en-tête : nom, auditeur, dates, état, référentiel, moteur', async () => {
    const { repository } = await setup();
    const { pages, ...header } = repository.getAuditReport(AUDIT_ID) ?? { pages: [] };
    expect(header).toEqual({
      id: AUDIT_ID,
      name: 'Médiathèque des Tilleuls',
      auditor: 'Camille',
      createdAt: NOW,
      finishedAt: null,
      status: 'review',
      rgaaVersion: '4.1.2',
      engine: { name: '@a11y-auditor/core', version: '0.0.0' },
    });
    expect(pages).toHaveLength(3);
  });

  it('pages dans l’ordre du plan : auditées (adresse finale, titre, 106 critères), non auditable (erreur)', async () => {
    const { repository } = await setup();
    const report = repository.getAuditReport(AUDIT_ID);
    const [page1, page2, page3] = report?.pages ?? [];
    expect(page1).toMatchObject({
      id: 'page-1',
      planned: { url: 'https://exemple.fr/', label: 'Accueil', type: 'accueil' },
      audited: true,
      finalUrl: 'https://exemple.fr/',
      title: 'Accueil',
    });
    expect(page2).toEqual({
      id: 'page-2',
      planned: { url: 'https://exemple.fr/absente', label: 'Absente' },
      audited: false,
      error: { kind: 'http_status', status: 404, message: 'Réponse HTTP 404.' },
    });
    expect(page3).toMatchObject({
      id: 'page-3',
      planned: { url: 'https://exemple.fr/contact?x=1', type: 'contact', group: 'blog' },
      audited: true,
      finalUrl: 'https://exemple.fr/contact',
      title: null,
    });
    for (const page of [page1, page3]) {
      if (page?.audited !== true) throw new Error('page auditée attendue');
      expect(page.criteria.map((row) => row.criterion)).toEqual(CRITERIA);
    }
  });

  it('critère non décidé : rien que l’absence de décision (ni proposition ni constat)', async () => {
    const { repository } = await setup();
    const page = repository.getAuditReport(AUDIT_ID)?.pages[0];
    if (page?.audited !== true) throw new Error('page auditée attendue');
    expect(page.criteria[0]).toEqual({
      criterion: '1.1',
      finalStatus: null,
      comment: null,
      nonConformities: [],
      attachments: [],
    });
  });

  it('critère décidé : statut, commentaire, non-conformités dans l’ordre, images', async () => {
    const { repository } = await setup();
    const second: NonConformity = {
      description: 'Bandeau illisible',
      recommendation: null,
      impact: null,
      quickWin: false,
      source: null,
    };
    repository.saveReview({
      auditId: AUDIT_ID,
      pageId: 'page-3',
      criterion: '1.1',
      revision: 0,
      status: 'NC',
      origin: 'manual',
      comment: 'Deux images concernées.',
      nonConformities: [nc, second],
    });
    const image = repository.addAttachment({
      auditId: AUDIT_ID,
      pageId: 'page-3',
      criterion: '1.1',
      file: '3f2a1b0c-4d5e-4f60-8a7b-9c0d1e2f3a4b.png',
      mediaType: 'image/png',
      size: 1234,
      caption: 'Logo du bandeau.',
    });
    repository.recordDecision({ auditId: AUDIT_ID, pageId: 'page-3', criterion: '1.2', to: 'C' });
    const page = repository.getAuditReport(AUDIT_ID)?.pages[2];
    if (page?.audited !== true) throw new Error('page auditée attendue');
    expect(page.criteria.slice(0, 2)).toEqual([
      {
        criterion: '1.1',
        finalStatus: 'NC',
        comment: 'Deux images concernées.',
        nonConformities: [nc, second],
        attachments: [image],
      },
      { criterion: '1.2', finalStatus: 'C', comment: null, nonConformities: [], attachments: [] },
    ]);
    // Les autres pages ne sont pas touchées.
    const other = repository.getAuditReport(AUDIT_ID)?.pages[0];
    if (other?.audited !== true) throw new Error('page auditée attendue');
    expect(other.criteria[0]?.finalStatus).toBeNull();
  });

  it('audit terminé : état et date de fin', async () => {
    const time = clock();
    const { repository } = await setup(time);
    decideAll(repository);
    time.set(LATER);
    repository.finishAudit(AUDIT_ID);
    expect(repository.getAuditReport(AUDIT_ID)).toMatchObject({
      status: 'done',
      finishedAt: LATER,
    });
  });

  it('brouillon : pas de pages', async () => {
    const { repository } = await setup();
    repository.createDraft({
      id: DRAFT_ID,
      name: 'Jardin botanique',
      plan: { pages: [{ url: 'https://exemple.fr/jardin' }] },
      useAi: false,
      info,
    });
    expect(repository.getAuditReport(DRAFT_ID)).toMatchObject({ status: 'draft', pages: [] });
  });
});
