import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, onTestFinished } from 'vitest';
import { createMemoryArtifactStore } from '../artifacts/index.ts';
import type { Finding } from '../model/index.ts';
import { loadRgaaReferential } from '../referential/index.ts';
import type { SampleAudit } from '../sample/index.ts';
import { reportInfoFixture, sampleAuditFixture } from './sample-audit.fixture.ts';
import {
  ATTACHMENT_LIMITS,
  AttachmentLimitError,
  AuditStateError,
  ReviewLimitError,
  UnknownAttachmentError,
  UnknownAuditError,
  UnknownVerdictError,
  openSqliteAuditRepository,
  type AttachmentInput,
  type AuditRepository,
} from './index.ts';

// Preuves (spec 5.4) : fichiers cités par la base, constats hors grille, images de l'auditeur.

const referential = loadRgaaReferential('4.1.2');
const info = reportInfoFixture(referential);
const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
const OTHER_ID = '0b7e2a4c-8d1f-4e3a-b5c6-7d8e9f0a1b2c';
const DRAFT_ID = '1d2e3f4a-5b6c-4d7e-8f90-a1b2c3d4e5f6';
const NOW = '2026-12-14T09:00:00.000Z';

/** Constat d'axe rattaché à un critère qui n'existe pas dans le RGAA 4.1.2. */
const OUT_OF_REFERENTIAL: Finding = {
  criterion: '14.1',
  detector: 'axe',
  ruleId: 'regle-hors-referentiel',
  level: 'review',
  message: 'Critère hors référentiel',
  evidence: [{ kind: 'element', selector: '#hors' }],
};

/** Exécution d'un détecteur de la page 1 de la fixture (modifiable). */
function page1Run(audit: SampleAudit, detector: string) {
  const page = audit.pages[0];
  if (page?.audit.ok !== true) throw new Error('page-1 non auditable');
  const run = page.audit.runs.find((r) => r.detector === detector);
  if (run?.outcome !== 'succeeded') throw new Error(`exécution ${detector} absente`);
  return run;
}

/** Fixture de 4.3, plus un constat hors référentiel après le constat `?` (ordre des exécutions gardé). */
function fixtureWithUnmapped(): SampleAudit {
  const audit = sampleAuditFixture(referential);
  page1Run(audit, 'axe').result.findings.push(OUT_OF_REFERENTIAL);
  return audit;
}

/** Fixture dont la capture du piège clavier a une autre clé. */
function fixtureWithOtherCapture(): SampleAudit {
  const audit = sampleAuditFixture(referential);
  const [trap] = page1Run(audit, 'keyboard').result.findings;
  if (trap === undefined) throw new Error('constat du piège absent');
  trap.evidence = trap.evidence.map((evidence) =>
    evidence.kind === 'screenshot'
      ? { kind: 'screenshot', ref: 'page-1/keyboard/boucle.png' }
      : evidence,
  );
  return audit;
}

async function save(repository: AuditRepository, id: string, audit: SampleAudit) {
  await repository.saveAudit({
    id,
    name: 'Médiathèque des Tilleuls',
    auditor: 'Camille',
    audit,
    info,
    artifacts: createMemoryArtifactStore(),
  });
}

/** Dépôt en mémoire : audit de fixture « à relire » (avec un constat hors référentiel), autre audit, brouillon. */
async function setup(file = ':memory:') {
  const repository = openSqliteAuditRepository(file, { now: () => new Date(NOW) });
  onTestFinished(() => repository.close());
  await save(repository, AUDIT_ID, fixtureWithUnmapped());
  await save(repository, OTHER_ID, fixtureWithOtherCapture());
  repository.createDraft({
    id: DRAFT_ID,
    name: 'Piscine municipale',
    plan: { pages: [{ url: 'https://exemple.fr/piscine' }] },
    useAi: false,
    info,
  });
  return repository;
}

async function temporaryFile(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'a11y-evidence-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return join(dir, 'audits.db');
}

function rawDatabase(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  onTestFinished(() => db.close());
  return db;
}

let fileCounter = 0;
/** Image valide pour le 1.1 de la page 1 ; nom de fichier différent à chaque appel. */
const image = (overrides: Partial<AttachmentInput> = {}): AttachmentInput => ({
  auditId: AUDIT_ID,
  pageId: 'page-1',
  criterion: '1.1',
  file: `00000000-0000-4000-8000-${String(++fileCounter).padStart(12, '0')}.png`,
  mediaType: 'image/png',
  size: 2048,
  caption: 'Logo du bandeau, sans alternative.',
  ...overrides,
});

describe('isAuditArtifact : fichiers cités par la base (spec 5.4, §4.3)', () => {
  it('captures des constats et instantanés des pages auditées de cet audit', async () => {
    const repository = await setup();
    for (const key of [
      'page-1/keyboard/piege.png',
      'page-1/snapshot/dom.html',
      'page-1/snapshot/capture.png',
      'page-3/snapshot/dom.html',
      'page-3/snapshot/capture.png',
    ]) {
      expect(repository.isAuditArtifact(AUDIT_ID, key), key).toBe(true);
    }
  });

  it('clé d’un autre audit, inconnue, d’une page non auditable ou valeur d’une autre preuve : non', async () => {
    const repository = await setup();
    expect(repository.isAuditArtifact(AUDIT_ID, 'page-1/keyboard/boucle.png')).toBe(false);
    expect(repository.isAuditArtifact(OTHER_ID, 'page-1/keyboard/boucle.png')).toBe(true);
    expect(repository.isAuditArtifact(OTHER_ID, 'page-1/keyboard/piege.png')).toBe(false);
    expect(repository.isAuditArtifact(AUDIT_ID, 'page-1/keyboard/autre.png')).toBe(false);
    expect(repository.isAuditArtifact(AUDIT_ID, 'page-2/snapshot/dom.html')).toBe(false);
    // `logo.png` est la valeur d'une preuve `excerpt`, pas une capture.
    expect(repository.isAuditArtifact(AUDIT_ID, 'logo.png')).toBe(false);
    expect(repository.isAuditArtifact(AUDIT_ID, '')).toBe(false);
  });

  it('audit inconnu ou brouillon : non', async () => {
    const repository = await setup();
    expect(repository.isAuditArtifact('inconnu', 'page-1/keyboard/piege.png')).toBe(false);
    expect(repository.isAuditArtifact(DRAFT_ID, 'page-1/snapshot/dom.html')).toBe(false);
  });
});

describe('page relue : instantané et constats hors grille (spec 5.4, §4.2 et §5)', () => {
  it('grille et écran d’un critère : clés du DOM rendu et de la capture pleine page', async () => {
    const repository = await setup();
    const refs = {
      domRef: 'page-1/snapshot/dom.html',
      screenshotRef: 'page-1/snapshot/capture.png',
    };
    expect(repository.getPageReview(AUDIT_ID, 'page-1')?.page).toMatchObject(refs);
    expect(repository.getCriterionReview(AUDIT_ID, 'page-1', '1.1')?.page).toMatchObject(refs);
    expect(repository.getPageReview(AUDIT_ID, 'page-3')?.page).toMatchObject({
      domRef: 'page-3/snapshot/dom.html',
      screenshotRef: 'page-3/snapshot/capture.png',
    });
  });

  it('nombre de constats hors grille : critère « ? » et critère hors référentiel', async () => {
    const repository = await setup();
    expect(repository.getPageReview(AUDIT_ID, 'page-1')?.unmappedCount).toBe(2);
    expect(repository.getPageReview(AUDIT_ID, 'page-3')?.unmappedCount).toBe(0);
    expect(repository.getPageReview(OTHER_ID, 'page-1')?.unmappedCount).toBe(1);
  });

  it('getUnmappedReview : constats complets, dans l’ordre des exécutions puis des constats', async () => {
    const repository = await setup();
    const review = repository.getUnmappedReview(AUDIT_ID, 'page-1');
    expect(review).toMatchObject({
      auditId: AUDIT_ID,
      auditName: 'Médiathèque des Tilleuls',
      auditStatus: 'review',
      page: { id: 'page-1', finalUrl: 'https://exemple.fr/', title: 'Accueil' },
    });
    expect(review?.findings).toEqual([
      {
        criterion: '?',
        detector: 'axe',
        ruleId: 'regle-inconnue',
        level: 'review',
        message: 'Règle non rattachée',
        evidence: [{ kind: 'element', selector: '#x' }],
      },
      OUT_OF_REFERENTIAL,
    ]);
    expect(repository.getUnmappedReview(AUDIT_ID, 'page-3')?.findings).toEqual([]);
  });

  it('getUnmappedReview : audit inconnu → null ; page non auditable ou inconnue → UnknownVerdictError', async () => {
    const repository = await setup();
    expect(repository.getUnmappedReview('inconnu', 'page-1')).toBeNull();
    expect(() => repository.getUnmappedReview(AUDIT_ID, 'page-2')).toThrow(UnknownVerdictError);
    expect(() => repository.getUnmappedReview(AUDIT_ID, 'page-9')).toThrow(UnknownVerdictError);
  });
});

describe('images de l’auditeur : ajout et lecture (spec 5.4, §6.7)', () => {
  it('ajout : image rendue avec son identifiant et sa date, dans l’ordre d’ajout', async () => {
    const repository = await setup();
    const first = repository.addAttachment(image({ caption: 'Logo du bandeau.' }));
    const second = repository.addAttachment(
      image({ mediaType: 'image/jpeg', file: 'aaaaaaaa-0000-4000-8000-000000000001.jpg', size: 9 }),
    );
    expect(first).toEqual({
      id: expect.any(Number) as number,
      pageId: 'page-1',
      criterion: '1.1',
      file: expect.stringMatching(/\.png$/) as string,
      mediaType: 'image/png',
      size: 2048,
      caption: 'Logo du bandeau.',
      createdAt: NOW,
    });
    expect(second).toMatchObject({
      file: 'aaaaaaaa-0000-4000-8000-000000000001.jpg',
      mediaType: 'image/jpeg',
      size: 9,
    });
    expect(second.id).not.toBe(first.id);
    expect(repository.listAttachments(AUDIT_ID, 'page-1', '1.1')).toEqual([first, second]);
    expect(repository.getCriterionReview(AUDIT_ID, 'page-1', '1.1')?.attachments).toEqual([
      first,
      second,
    ]);
  });

  it('images rangées par audit, page et critère ; nombre par ligne de la grille', async () => {
    const repository = await setup();
    repository.addAttachment(image());
    repository.addAttachment(image());
    repository.addAttachment(image({ criterion: '12.9' }));
    repository.addAttachment(image({ pageId: 'page-3' }));
    repository.addAttachment(image({ auditId: OTHER_ID }));
    const rows = repository.getPageReview(AUDIT_ID, 'page-1')?.criteria ?? [];
    expect(rows.find((row) => row.criterion === '1.1')?.attachmentCount).toBe(2);
    expect(rows.find((row) => row.criterion === '12.9')?.attachmentCount).toBe(1);
    expect(rows.filter((row) => row.attachmentCount > 0)).toHaveLength(2);
    expect(repository.listAttachments(AUDIT_ID, 'page-3', '1.1')).toHaveLength(1);
    expect(repository.listAttachments(OTHER_ID, 'page-1', '1.1')).toHaveLength(1);
    expect(repository.listAttachments(AUDIT_ID, 'page-1', '3.2')).toEqual([]);
  });

  it('getAttachment : image de cet audit seulement', async () => {
    const repository = await setup();
    const added = repository.addAttachment(image());
    expect(repository.getAttachment(AUDIT_ID, added.id)).toEqual(added);
    expect(repository.getAttachment(OTHER_ID, added.id)).toBeNull();
    expect(repository.getAttachment('inconnu', added.id)).toBeNull();
    expect(repository.getAttachment(AUDIT_ID, added.id + 1000)).toBeNull();
  });

  it('ni le statut, ni la révision, ni le journal ne changent', async () => {
    const repository = await setup();
    const added = repository.addAttachment(image());
    repository.deleteAttachment(AUDIT_ID, added.id);
    expect(repository.getCriterionReview(AUDIT_ID, 'page-1', '1.1')).toMatchObject({
      finalStatus: null,
      revision: 0,
      updatedAt: null,
      decisions: [],
    });
  });

  it('listAttachments : verdict absent → UnknownVerdictError', async () => {
    const repository = await setup();
    expect(() => repository.listAttachments(AUDIT_ID, 'page-2', '1.1')).toThrow(
      UnknownVerdictError,
    );
    expect(() => repository.listAttachments(AUDIT_ID, 'page-1', '?')).toThrow(UnknownVerdictError);
  });
});

describe('images de l’auditeur : refus (spec 5.4, §6.1 et §6.7)', () => {
  it('audit inconnu → UnknownAuditError ; brouillon → AuditStateError', async () => {
    const repository = await setup();
    expect(() => repository.addAttachment(image({ auditId: 'inconnu' }))).toThrow(
      UnknownAuditError,
    );
    expect(() => repository.addAttachment(image({ auditId: DRAFT_ID }))).toThrow(AuditStateError);
  });

  it('verdict absent : page non auditable, page inconnue, critère « ? » ou hors référentiel', async () => {
    const repository = await setup();
    for (const target of [
      { pageId: 'page-2' },
      { pageId: 'page-9' },
      { criterion: '?' },
      { criterion: '14.1' },
    ]) {
      expect(() => repository.addAttachment(image(target)), JSON.stringify(target)).toThrow(
        UnknownVerdictError,
      );
    }
  });

  it('légende vide, faite d’espaces ou trop longue → ReviewLimitError ; 300 caractères acceptés', async () => {
    const repository = await setup();
    for (const caption of ['', '   ', 'é'.repeat(ATTACHMENT_LIMITS.caption + 1)]) {
      expect(() => repository.addAttachment(image({ caption }))).toThrow(ReviewLimitError);
    }
    expect(repository.listAttachments(AUDIT_ID, 'page-1', '1.1')).toEqual([]);
    const longest = 'é'.repeat(ATTACHMENT_LIMITS.caption);
    expect(repository.addAttachment(image({ caption: longest })).caption).toBe(longest);
  });

  it('10 images par critère et par page : la 11e → AttachmentLimitError, rien n’est écrit', async () => {
    const repository = await setup();
    for (let n = 0; n < ATTACHMENT_LIMITS.perCriterion; n++) repository.addAttachment(image());
    expect(() => repository.addAttachment(image())).toThrow(AttachmentLimitError);
    expect(repository.listAttachments(AUDIT_ID, 'page-1', '1.1')).toHaveLength(10);
    // Les autres critères et les autres pages ne sont pas limités par celui-ci.
    expect(() => repository.addAttachment(image({ criterion: '3.2' }))).not.toThrow();
    expect(() => repository.addAttachment(image({ pageId: 'page-3' }))).not.toThrow();
  });

  it('audit qui n’est plus « à relire » : ajout et suppression refusés (AuditStateError)', async () => {
    const file = await temporaryFile();
    const repository = await setup(file);
    const added = repository.addAttachment(image());
    rawDatabase(file).exec(`UPDATE audit SET status = 'done' WHERE id = '${AUDIT_ID}'`);
    expect(() => repository.addAttachment(image())).toThrow(AuditStateError);
    expect(() => repository.deleteAttachment(AUDIT_ID, added.id)).toThrow(AuditStateError);
    expect(repository.listAttachments(AUDIT_ID, 'page-1', '1.1')).toEqual([added]);
  });

  it('même nom de fichier deux fois : refusé', async () => {
    const repository = await setup();
    const added = repository.addAttachment(image());
    expect(() => repository.addAttachment(image({ file: added.file }))).toThrow();
    expect(repository.listAttachments(AUDIT_ID, 'page-1', '1.1')).toEqual([added]);
  });
});

describe('images de l’auditeur : suppression (spec 5.4, §6.1)', () => {
  it('supprimée : rendue (fichier à effacer), plus listée, plus lisible', async () => {
    const repository = await setup();
    const kept = repository.addAttachment(image());
    const removed = repository.addAttachment(image());
    expect(repository.deleteAttachment(AUDIT_ID, removed.id)).toEqual(removed);
    expect(repository.listAttachments(AUDIT_ID, 'page-1', '1.1')).toEqual([kept]);
    expect(repository.getAttachment(AUDIT_ID, removed.id)).toBeNull();
  });

  it('image déjà supprimée, inconnue ou d’un autre audit → UnknownAttachmentError', async () => {
    const repository = await setup();
    const added = repository.addAttachment(image());
    expect(() => repository.deleteAttachment(OTHER_ID, added.id)).toThrow(UnknownAttachmentError);
    expect(repository.getAttachment(AUDIT_ID, added.id)).toEqual(added);
    repository.deleteAttachment(AUDIT_ID, added.id);
    expect(() => repository.deleteAttachment(AUDIT_ID, added.id)).toThrow(UnknownAttachmentError);
    expect(() => repository.deleteAttachment('inconnu', 1)).toThrow(UnknownAttachmentError);
  });
});

describe('images de l’auditeur : garanties de la base (spec 5.4, §6.2)', () => {
  /** Rang du verdict 1.1 de la page 1. */
  function verdictRowid(db: DatabaseSync): number {
    const row = db
      .prepare(
        `SELECT v.id FROM criterion_verdict v JOIN page p ON v.page_rowid = p.id
         WHERE p.audit_id = ? AND p.page_id = 'page-1' AND v.criterion = '1.1'`,
      )
      .get(AUDIT_ID);
    return Number(row?.['id']);
  }

  interface AttachmentRow {
    verdict_rowid: number;
    file: string;
    media_type: string;
    size: number;
    caption: string;
    created_at: string;
  }

  const insert = (db: DatabaseSync, values: Partial<AttachmentRow>) => {
    const row: AttachmentRow = {
      verdict_rowid: verdictRowid(db),
      file: 'bbbbbbbb-0000-4000-8000-000000000001.png',
      media_type: 'image/png',
      size: 10,
      caption: 'Légende',
      created_at: NOW,
      ...values,
    };
    db.prepare(
      `INSERT INTO attachment (verdict_rowid, file, media_type, size, caption, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(row.verdict_rowid, row.file, row.media_type, row.size, row.caption, row.created_at);
  };

  it('type de média hors liste, taille nulle, légende vide ou trop longue, verdict inconnu : refusés', async () => {
    const file = await temporaryFile();
    await setup(file);
    const db = rawDatabase(file);
    db.exec('PRAGMA foreign_keys = ON');
    expect(() => insert(db, { media_type: 'image/svg+xml' })).toThrow(/CHECK/);
    expect(() => insert(db, { size: 0 })).toThrow(/CHECK/);
    expect(() => insert(db, { caption: '' })).toThrow(/CHECK/);
    expect(() => insert(db, { caption: 'x'.repeat(301) })).toThrow(/CHECK/);
    expect(() => insert(db, { verdict_rowid: 999_999 })).toThrow(/FOREIGN KEY/);
    expect(() => insert(db, {})).not.toThrow();
  });
});
