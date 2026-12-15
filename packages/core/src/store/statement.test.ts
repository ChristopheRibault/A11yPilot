import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, onTestFinished } from 'vitest';
import { createMemoryArtifactStore } from '../artifacts/index.ts';
import { loadRgaaReferential } from '../referential/index.ts';
import { requiredFieldsFixture, statementFieldsFixture } from '../statement/statement.fixture.ts';
import {
  rateExampleStatuses,
  recordStatuses,
  reportInfoFixture,
  sampleAuditFixture,
} from './sample-audit.fixture.ts';
import {
  AuditStateError,
  EMPTY_STATEMENT_FIELDS,
  ReviewLimitError,
  StatementConflictError,
  StoreCorruptError,
  UnknownAuditError,
  openSqliteAuditRepository,
} from './index.ts';

// Saisie de la déclaration d'accessibilité (spec 5.6, §6).

const referential = loadRgaaReferential('4.1.2');
const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
const OTHER_ID = '3c4d5e6f-7081-4923-8b4c-5d6e7f809102';
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
const NOW = '2026-12-15T09:00:00.000Z';
const LATER = '2026-12-15T10:00:00.000Z';

/** Deux audits de fixture terminés, horloge réglable. */
async function setup(file = ':memory:') {
  let current = new Date(NOW);
  const repository = openSqliteAuditRepository(file, { now: () => current });
  onTestFinished(() => repository.close());
  for (const id of [AUDIT_ID, OTHER_ID]) {
    await repository.saveAudit({
      id,
      name: 'Médiathèque des Tilleuls',
      audit: sampleAuditFixture(referential),
      info: reportInfoFixture(referential),
      artifacts: createMemoryArtifactStore(),
    });
    recordStatuses(repository, id, rateExampleStatuses(referential));
    repository.finishAudit(id);
  }
  return { repository, setNow: (iso: string) => void (current = new Date(iso)) };
}

describe('saveStatement et getStatement (spec 5.6, §6)', () => {
  it('rien d’enregistré, ou audit inconnu : null', async () => {
    const { repository } = await setup();
    expect(repository.getStatement(AUDIT_ID)).toBeNull();
    expect(repository.getStatement(UNKNOWN_ID)).toBeNull();
  });

  it('enregistrement puis relecture : saisie, révision, date ; l’autre audit n’a rien', async () => {
    const { repository } = await setup();
    const fields = statementFieldsFixture();
    const saved = repository.saveStatement({ auditId: AUDIT_ID, revision: 0, fields });
    expect(saved).toEqual({ auditId: AUDIT_ID, revision: 1, fields, updatedAt: NOW });
    expect(repository.getStatement(AUDIT_ID)).toEqual(saved);
    expect(repository.getStatement(OTHER_ID)).toBeNull();
  });

  it('saisie incomplète, même vide : enregistrée', async () => {
    const { repository } = await setup();
    const input = { auditId: AUDIT_ID, revision: 0, fields: { ...EMPTY_STATEMENT_FIELDS } };
    expect(repository.saveStatement(input).fields).toEqual(EMPTY_STATEMENT_FIELDS);
  });

  it('nouvel enregistrement : remplace, révision suivante, nouvelle date', async () => {
    const { repository, setNow } = await setup();
    repository.saveStatement({ auditId: AUDIT_ID, revision: 0, fields: requiredFieldsFixture() });
    setNow(LATER);
    const fields = requiredFieldsFixture({ organisation: 'Communauté des Trois Rivières' });
    repository.saveStatement({ auditId: AUDIT_ID, revision: 1, fields });
    expect(repository.getStatement(AUDIT_ID)).toEqual({
      auditId: AUDIT_ID,
      revision: 2,
      fields,
      updatedAt: LATER,
    });
  });

  it('révision dépassée : StatementConflictError, rien n’est écrit', async () => {
    const { repository } = await setup();
    const fields = requiredFieldsFixture();
    repository.saveStatement({ auditId: AUDIT_ID, revision: 0, fields });
    const stale = {
      auditId: AUDIT_ID,
      revision: 0,
      fields: requiredFieldsFixture({ organisation: 'Autre' }),
    };
    expect(() => repository.saveStatement(stale)).toThrow(StatementConflictError);
    expect(() => repository.saveStatement(stale)).toThrow(
      expect.objectContaining({ currentRevision: 1 }),
    );
    expect(repository.getStatement(AUDIT_ID)?.fields).toEqual(fields);
  });

  it('audit non terminé : AuditStateError ; audit inconnu : UnknownAuditError', async () => {
    const { repository } = await setup();
    repository.reopenAudit(AUDIT_ID);
    const fields = requiredFieldsFixture();
    expect(() => repository.saveStatement({ auditId: AUDIT_ID, revision: 0, fields })).toThrow(
      AuditStateError,
    );
    expect(() => repository.saveStatement({ auditId: UNKNOWN_ID, revision: 0, fields })).toThrow(
      UnknownAuditError,
    );
  });

  it('valeur fausse : ReviewLimitError, rien n’est écrit', async () => {
    const { repository } = await setup();
    const fields = requiredFieldsFixture({ siteUrl: 'javascript:alert(1)' });
    expect(() => repository.saveStatement({ auditId: AUDIT_ID, revision: 0, fields })).toThrow(
      ReviewLimitError,
    );
    expect(repository.getStatement(AUDIT_ID)).toBeNull();
  });

  it('reprise de la relecture puis nouvelle fin : saisie gardée', async () => {
    const { repository } = await setup();
    const fields = requiredFieldsFixture();
    const saved = repository.saveStatement({ auditId: AUDIT_ID, revision: 0, fields });
    repository.reopenAudit(AUDIT_ID);
    expect(repository.getStatement(AUDIT_ID)).toEqual(saved);
    repository.finishAudit(AUDIT_ID);
    expect(repository.getStatement(AUDIT_ID)).toEqual(saved);
  });

  it.each([
    ['JSON illisible', '{'],
    ['champs absents', '{"organisation":"Ville"}'],
    ['valeur du mauvais type', JSON.stringify({ ...EMPTY_STATEMENT_FIELDS, tools: 'x' })],
  ])('base abîmée, %s : StoreCorruptError', async (_name, json) => {
    const dir = await mkdtemp(join(tmpdir(), 'a11y-statement-'));
    onTestFinished(() => rm(dir, { recursive: true, force: true }));
    const file = join(dir, 'audits.db');
    const { repository } = await setup(file);
    repository.saveStatement({ auditId: AUDIT_ID, revision: 0, fields: requiredFieldsFixture() });
    const db = new DatabaseSync(file);
    db.prepare('UPDATE statement SET fields = ? WHERE audit_id = ?').run(json, AUDIT_ID);
    db.close();
    expect(() => repository.getStatement(AUDIT_ID)).toThrow(StoreCorruptError);
  });
});

describe('findStatementForSite : reprise pour le même site (spec 5.6, §5.1 et §10.2)', () => {
  it('aucune déclaration, ou un autre site : null', async () => {
    const { repository } = await setup();
    expect(repository.findStatementForSite('https://exemple.fr/')).toBeNull();
    repository.saveStatement({ auditId: AUDIT_ID, revision: 0, fields: requiredFieldsFixture() });
    expect(repository.findStatementForSite('https://jardin.exemple.fr/')).toBeNull();
    expect(repository.findStatementForSite('https://exemple.fr/jardin')).toBeNull();
    expect(repository.findStatementForSite('')).toBeNull();
  });

  it('même adresse à la casse de l’hôte et à la barre finale près', async () => {
    const { repository } = await setup();
    const fields = requiredFieldsFixture({ siteUrl: 'https://Exemple.fr' });
    const saved = repository.saveStatement({ auditId: AUDIT_ID, revision: 0, fields });
    expect(repository.findStatementForSite('https://exemple.fr/')).toEqual(saved);
  });

  it('saisies sans adresse : jamais reprises', async () => {
    const { repository } = await setup();
    const fields = requiredFieldsFixture({ siteUrl: '' });
    repository.saveStatement({ auditId: AUDIT_ID, revision: 0, fields });
    expect(repository.findStatementForSite('')).toBeNull();
  });

  it('plusieurs déclarations : la dernière enregistrée', async () => {
    const { repository, setNow } = await setup();
    const save = (auditId: string, revision: number, organisation: string) =>
      repository.saveStatement({
        auditId,
        revision,
        fields: requiredFieldsFixture({ organisation }),
      });
    save(AUDIT_ID, 0, 'Ancien');
    setNow(LATER);
    save(OTHER_ID, 0, 'Récent');
    expect(repository.findStatementForSite('https://exemple.fr/')?.auditId).toBe(OTHER_ID);
    setNow('2026-12-15T11:00:00.000Z');
    save(AUDIT_ID, 1, 'Corrigé');
    expect(repository.findStatementForSite('https://exemple.fr/')?.fields.organisation).toBe(
      'Corrigé',
    );
  });
});
