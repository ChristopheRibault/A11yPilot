import { describe, expect, it, onTestFinished } from 'vitest';
import { createMemoryArtifactStore } from '../artifacts/index.ts';
import { loadRgaaReferential } from '../referential/index.ts';
import {
  rateExampleStatuses,
  recordStatuses,
  reportInfoFixture,
  sampleAuditFixture,
} from '../store/sample-audit.fixture.ts';
import {
  openSqliteAuditRepository,
  statementAuditFrom,
  type AuditRepository,
  type FinalStatus,
  type NonConformity,
} from '../store/index.ts';

const referential = loadRgaaReferential('4.1.2');
const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';

/** Audit de fixture (page-2 non auditable), « à relire ». */
async function setup() {
  const repository = openSqliteAuditRepository(':memory:');
  onTestFinished(() => repository.close());
  await repository.saveAudit({
    id: AUDIT_ID,
    name: 'Médiathèque des Tilleuls',
    audit: sampleAuditFixture(referential),
    info: reportInfoFixture(referential),
    artifacts: createMemoryArtifactStore(),
  });
  return repository;
}

const everywhere = (status: FinalStatus) =>
  Object.fromEntries(referential.criteria.map((criterion) => [criterion.id, status]));

function review(
  repository: AuditRepository,
  pageId: string,
  criterion: string,
  status: FinalStatus,
  descriptions: string[],
) {
  const current = repository.getCriterionReview(AUDIT_ID, pageId, criterion);
  repository.saveReview({
    auditId: AUDIT_ID,
    pageId,
    criterion,
    revision: current?.revision ?? 0,
    status,
    origin: 'manual',
    comment: 'Commentaire interne.',
    nonConformities: descriptions.map((description): NonConformity => ({
      description,
      recommendation: 'Recommandation interne.',
      impact: 'majeur',
      quickWin: true,
      source: 'axe/image-alt',
    })),
  });
}

function auditOf(repository: AuditRepository) {
  const report = repository.getAuditReport(AUDIT_ID);
  if (report === null) throw new Error('rapport attendu');
  return statementAuditFrom(report, referential);
}

describe('statementAuditFrom : apport de l’audit (spec 5.6, §3 et §4, règle 1)', () => {
  it('audit à relire, même entièrement décidé : refus « not_finished »', async () => {
    const repository = await setup();
    expect(auditOf(repository)).toEqual({ ok: false, reason: 'not_finished' });
    recordStatuses(repository, AUDIT_ID, rateExampleStatuses(referential));
    expect(auditOf(repository)).toEqual({ ok: false, reason: 'not_finished' });
  });

  it('terminé mais incomplet (décision effacée ensuite) : refus « incomplete »', async () => {
    const repository = await setup();
    recordStatuses(repository, AUDIT_ID, rateExampleStatuses(referential));
    repository.finishAudit(AUDIT_ID);
    repository.recordDecision({ auditId: AUDIT_ID, pageId: 'page-1', criterion: '1.1', to: null });
    expect(auditOf(repository)).toEqual({ ok: false, reason: 'incomplete' });
  });

  it('tout non applicable : pas de taux, refus « not_applicable »', async () => {
    const repository = await setup();
    recordStatuses(repository, AUDIT_ID, {
      'page-1': everywhere('NA'),
      'page-3': everywhere('NA'),
    });
    repository.finishAudit(AUDIT_ID);
    expect(auditOf(repository)).toEqual({ ok: false, reason: 'not_applicable' });
  });

  it('audit terminé : taux, niveau, critères non conformes dans l’ordre, pages auditées seulement', async () => {
    const repository = await setup();
    recordStatuses(repository, AUDIT_ID, rateExampleStatuses(referential));
    repository.finishAudit(AUDIT_ID);
    const result = auditOf(repository);
    if (!result.ok) throw new Error(result.reason);
    const { audit } = result;
    expect(audit).toMatchObject({ rgaaVersion: '4.1.2', level: 'partielle' });
    expect(audit.globalRate).toBeCloseTo(85 / 98, 10);
    expect(audit.averageRate).toBeCloseTo((88 / 98 + 94 / 98) / 2, 10);
    expect(audit.failures.map((failure) => failure.criterion)).toEqual([
      ...['1.1', '1.2', '1.3', '3.1', '3.2', '3.3', '6.1', '6.2', '8.1', '8.2'],
      ...['10.1', '11.1', '12.1'],
    ]);
    expect(audit.failures.map((failure) => failure.descriptions)).toEqual(
      Array<string[]>(13).fill([]),
    );
    // Intitulé officiel sans lien Markdown ; adresse finale ; page-2 non auditable absente.
    for (const { title } of audit.failures) expect(title).not.toMatch(/\]\(/);
    expect(audit.pages).toEqual([
      { title: 'Accueil', url: 'https://exemple.fr/' },
      { title: null, url: 'https://exemple.fr/contact' },
    ]);
  });

  it('descriptions de toutes les pages, identiques regroupées ; rien d’interne', async () => {
    const repository = await setup();
    recordStatuses(repository, AUDIT_ID, rateExampleStatuses(referential));
    review(repository, 'page-1', '1.1', 'NC', ['Logo sans alternative.', 'Plan sans alternative.']);
    review(repository, 'page-3', '1.1', 'NC', [
      'Logo  sans\nalternative. ',
      'Photo sans alternative.',
    ]);
    repository.finishAudit(AUDIT_ID);
    const result = auditOf(repository);
    if (!result.ok) throw new Error(result.reason);
    expect(result.audit.failures[0]).toMatchObject({
      criterion: '1.1',
      descriptions: ['Logo sans alternative.', 'Plan sans alternative.', 'Photo sans alternative.'],
    });
    expect(JSON.stringify(result.audit)).not.toMatch(/interne|majeur|axe\//);
  });

  it('critère redevenu conforme : exclu, même si des descriptions restent', async () => {
    const repository = await setup();
    recordStatuses(repository, AUDIT_ID, rateExampleStatuses(referential));
    review(repository, 'page-1', '1.2', 'C', ['Ancienne description.']);
    repository.finishAudit(AUDIT_ID);
    const result = auditOf(repository);
    if (!result.ok) throw new Error(result.reason);
    expect(result.audit.failures.map((failure) => failure.criterion)).not.toContain('1.2');
    expect(JSON.stringify(result.audit)).not.toContain('Ancienne description');
  });
});
