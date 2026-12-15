import type { DatabaseSync, SQLInputValue, SQLOutputValue } from 'node:sqlite';
import type { CriterionVerdict, PageAggregation } from '../aggregate/index.ts';
import { SNAPSHOT_ARTIFACT_DIR, type ArtifactStore } from '../artifacts/index.ts';
import type { CollectError, PageSnapshot } from '../collect/index.ts';
import { truncateExcerpt } from '../detectors/excerpt.ts';
import {
  detectorRunSchema,
  type DetectorRun,
  type Evidence,
  type Finding,
  type ProposedStatus,
} from '../model/index.ts';
import { loadRgaaReferential } from '../referential/index.ts';
import type { ReportAi, ReportInfo } from '../report/index.ts';
import {
  aggregateSample,
  type AuditPlan,
  type PageType,
  type PlannedPage,
  type SampleAudit,
  type SamplePageAudit,
} from '../sample/index.ts';
import { checkStatementFields, statementFieldsSchema } from '../statement/fields.ts';
import { openDatabase } from './schema.ts';
import {
  AuditExistsError,
  AuditIncompleteError,
  AuditStateError,
  NoopDecisionError,
  RUN_STALE_AFTER_MS,
  RunInProgressError,
  UnknownAuditError,
  StoreCorruptError,
  UnknownVerdictError,
  REVIEW_LIMITS,
  ReviewConflictError,
  ReviewLimitError,
  StatementConflictError,
  type StatementInput,
  type StoredStatement,
  ATTACHMENT_LIMITS,
  AttachmentLimitError,
  UnknownAttachmentError,
  type Attachment,
  type AttachmentInput,
  type AttachmentMediaType,
  type UnmappedReview,
  USER_IMPACTS,
  type AuditReport,
  type AuditReportCriterion,
  type AuditReportPage,
  type AuditRepository,
  type AuditRun,
  type AuditStatus,
  type CompleteRunInput,
  type CriterionReview,
  type DecisionInput,
  type DecisionOrigin,
  type DecisionRecord,
  type DraftInput,
  type DraftUpdate,
  type FinalStatus,
  type FinalVerdict,
  type NonConformity,
  type PageReview,
  type ReviewedPage,
  type ReviewInput,
  type ReviewSaved,
  type UserImpact,
  type RunOutcome,
  type RunProgress,
  type SavedAuditInput,
  type SqliteRepositoryOptions,
  type StoredAudit,
  type StoredAuditSummary,
  type StoredPage,
  type StoredPageAudit,
} from './types.ts';

export { STORE_SCHEMA_VERSION } from './schema.ts';

/** Longueurs maximales du motif et de l'auteur d'une décision (spec 4.3, §6). */
const MAX_REASON_LENGTH = 2000;
const MAX_AUTHOR_LENGTH = 100;

type Row = Record<string, SQLOutputValue>;

// --- Lecture typée des lignes : une valeur inattendue vient d'une base modifiée hors de l'outil. ---

function text(row: Row, column: string): string {
  const value = row[column];
  if (typeof value !== 'string') throw new StoreCorruptError(`colonne ${column} : texte attendu.`);
  return value;
}

function optionalText(row: Row, column: string): string | null {
  return row[column] === null ? null : text(row, column);
}

function integer(row: Row, column: string): number {
  const value = row[column];
  if (typeof value !== 'number') throw new StoreCorruptError(`colonne ${column} : nombre attendu.`);
  return value;
}

function json<T>(row: Row, column: string): T {
  try {
    return JSON.parse(text(row, column)) as T;
  } catch (error) {
    if (error instanceof StoreCorruptError) throw error;
    throw new StoreCorruptError(`colonne ${column} : JSON illisible.`);
  }
}

function optionalJson<T>(row: Row, column: string): T | null {
  return row[column] === null ? null : json<T>(row, column);
}

/** Propriété facultative : présente seulement si la colonne n'est pas nulle. */
function optional<K extends string>(key: K, value: string | null): Partial<Record<K, string>> {
  return value === null ? {} : ({ [key]: value } as Record<K, string>);
}

const toJson = (value: unknown): string => JSON.stringify(value);

// --- Écriture ---

interface Statements {
  insertPage: ReturnType<DatabaseSync['prepare']>;
  insertRun: ReturnType<DatabaseSync['prepare']>;
  insertFinding: ReturnType<DatabaseSync['prepare']>;
  insertEvidence: ReturnType<DatabaseSync['prepare']>;
  insertVerdict: ReturnType<DatabaseSync['prepare']>;
}

function prepareInserts(db: DatabaseSync): Statements {
  return {
    insertPage: db.prepare(
      `INSERT INTO page (audit_id, page_id, position, url, label, type, page_group, requested_url, error,
         final_url, http_status, content_type, doctype, lang, title, viewport, browser, collected_at,
         duration_ms, warnings, dom_ref, screenshot_ref, aggregation_warnings)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ),
    insertRun: db.prepare(
      `INSERT INTO detector_run (page_rowid, position, detector, detector_version, criteria, started_at,
         duration_ms, outcome, error, not_applicable, warnings)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ),
    insertFinding: db.prepare(
      `INSERT INTO finding (run_rowid, position, criterion, test, detector, rule_id, level, message,
         recommendation, help_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ),
    insertEvidence: db.prepare(
      'INSERT INTO evidence (finding_rowid, position, kind, data) VALUES (?, ?, ?, ?)',
    ),
    insertVerdict: db.prepare(
      `INSERT INTO criterion_verdict (page_rowid, position, criterion, proposed_status, covered_by,
         failed_detectors, not_applicable_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ),
  };
}

/** Exécute `work` dans une transaction : tout ou rien. */
function transaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const snapshotRefs = (pageId: string) => ({
  dom: `${pageId}/${SNAPSHOT_ARTIFACT_DIR}/dom.html`,
  screenshot: `${pageId}/${SNAPSHOT_ARTIFACT_DIR}/capture.png`,
});

/** DOM rendu et capture pleine page de chaque page auditable, dans l'entrepôt de l'audit. */
async function writeSnapshots(
  pages: readonly SamplePageAudit[],
  artifacts: ArtifactStore,
): Promise<void> {
  await Promise.all(
    pages.flatMap(({ id, audit }) => {
      if (!audit.ok) return [];
      const refs = snapshotRefs(id);
      return [
        artifacts.put(refs.dom, new TextEncoder().encode(audit.snapshot.dom)),
        artifacts.put(refs.screenshot, audit.snapshot.screenshot),
      ];
    }),
  );
}

function insertRun(statements: Statements, pageRowid: number, run: DetectorRun, position: number) {
  const succeeded = run.outcome === 'succeeded';
  const { lastInsertRowid } = statements.insertRun.run(
    pageRowid,
    position,
    run.detector,
    run.detectorVersion,
    toJson(run.criteria),
    run.startedAt,
    run.durationMs,
    run.outcome,
    succeeded ? null : run.error.message,
    succeeded ? toJson(run.result.notApplicable) : null,
    succeeded ? toJson(run.result.warnings) : null,
  );
  if (!succeeded) return;
  run.result.findings.forEach((finding, index) => {
    const inserted = statements.insertFinding.run(
      lastInsertRowid,
      index,
      finding.criterion,
      finding.test ?? null,
      finding.detector,
      finding.ruleId,
      finding.level,
      finding.message,
      finding.recommendation ?? null,
      finding.helpUrl ?? null,
    );
    finding.evidence.forEach((evidence, rank) => {
      statements.insertEvidence.run(
        inserted.lastInsertRowid,
        rank,
        evidence.kind,
        toJson(evidence),
      );
    });
  });
}

function pageValues(auditId: string, page: SamplePageAudit, position: number): SQLInputValue[] {
  const { planned, audit } = page;
  const head: SQLInputValue[] = [
    auditId,
    page.id,
    position,
    planned.url,
    planned.label ?? null,
    planned.type ?? null,
    planned.group ?? null,
  ];
  if (!audit.ok) {
    return [...head, audit.requestedUrl, toJson(audit.error), ...Array<null>(14).fill(null)];
  }
  const { snapshot } = audit;
  const refs = snapshotRefs(page.id);
  return [
    ...head,
    snapshot.requestedUrl,
    null,
    snapshot.finalUrl,
    snapshot.status,
    snapshot.contentType,
    snapshot.doctype === null ? null : toJson(snapshot.doctype),
    snapshot.lang,
    snapshot.title,
    toJson(snapshot.viewport),
    toJson(snapshot.browser),
    snapshot.collectedAt,
    snapshot.durationMs,
    toJson(snapshot.warnings),
    refs.dom,
    refs.screenshot,
    toJson(audit.aggregation.warnings),
  ];
}

/** Ligne `audit` (brouillon ou audit de la CLI). */
interface AuditRow {
  id: string;
  createdAt: string;
  name: string | null;
  auditor: string | null;
  status: AuditStatus;
  info: Pick<ReportInfo, 'engine' | 'referential'>;
  plan: AuditPlan;
  useAi: boolean;
}

function insertAuditRow(db: DatabaseSync, row: AuditRow): void {
  db.prepare(
    `INSERT INTO audit (id, created_at, name, auditor, status, rgaa_version, engine_name,
       engine_version, plan, use_ai, ai, warnings)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, '[]')`,
  ).run(
    row.id,
    row.createdAt,
    row.name,
    row.auditor,
    row.status,
    row.info.referential.version,
    row.info.engine.name,
    row.info.engine.version,
    toJson(row.plan),
    row.useAi ? 1 : 0,
  );
}

/** Résultats d'un audit : moteur, IA, avertissements, pages, exécutions et verdicts. */
function insertResults(db: DatabaseSync, id: string, audit: SampleAudit, info: ReportInfo): void {
  const statements = prepareInserts(db);
  db.prepare(
    `UPDATE audit SET rgaa_version = ?, engine_name = ?, engine_version = ?, plan = ?, ai = ?,
       warnings = ? WHERE id = ?`,
  ).run(
    info.referential.version,
    info.engine.name,
    info.engine.version,
    toJson(audit.plan),
    info.ai == null ? null : toJson(info.ai),
    toJson(audit.warnings),
    id,
  );
  audit.pages.forEach((page, position) => {
    const { lastInsertRowid: pageRowid } = statements.insertPage.run(
      ...pageValues(id, page, position),
    );
    if (!page.audit.ok) return;
    page.audit.runs.forEach((run, index) => {
      insertRun(statements, Number(pageRowid), run, index);
    });
    page.audit.aggregation.verdicts.forEach((verdict, index) => {
      statements.insertVerdict.run(
        pageRowid,
        index,
        verdict.criterion,
        verdict.proposedStatus,
        toJson(verdict.coveredBy),
        toJson(verdict.failedDetectors),
        toJson(verdict.notApplicableBy),
      );
    });
  });
}

function insertAudit(db: DatabaseSync, input: SavedAuditInput, createdAt: string): void {
  const { id, audit, info } = input;
  insertAuditRow(db, {
    id,
    createdAt,
    name: input.name ?? null,
    auditor: input.auditor ?? null,
    status: 'review',
    info,
    plan: audit.plan,
    useAi: info.ai != null,
  });
  insertResults(db, id, audit, info);
}

// --- Lecture ---

function readFinding(row: Row, evidence: Evidence[]): Finding {
  return {
    criterion: text(row, 'criterion'),
    ...optional('test', optionalText(row, 'test')),
    detector: text(row, 'detector'),
    ruleId: text(row, 'rule_id'),
    level: text(row, 'level') as Finding['level'],
    message: text(row, 'message'),
    ...optional('recommendation', optionalText(row, 'recommendation')),
    ...optional('helpUrl', optionalText(row, 'help_url')),
    evidence,
  };
}

/** Exécutions d'une page, validées par le schéma du modèle (base modifiée → `StoreCorruptError`). */
function readRuns(db: DatabaseSync, pageRowid: number): DetectorRun[] {
  const findingRows = db
    .prepare(
      `SELECT f.* FROM finding f JOIN detector_run r ON f.run_rowid = r.id
       WHERE r.page_rowid = ? ORDER BY f.run_rowid, f.position`,
    )
    .all(pageRowid);
  const evidenceRows = db
    .prepare(
      `SELECT e.finding_rowid, e.data FROM evidence e
       JOIN finding f ON e.finding_rowid = f.id JOIN detector_run r ON f.run_rowid = r.id
       WHERE r.page_rowid = ? ORDER BY e.finding_rowid, e.position`,
    )
    .all(pageRowid);
  const evidenceByFinding = new Map<number, Evidence[]>();
  for (const row of evidenceRows) {
    const key = integer(row, 'finding_rowid');
    evidenceByFinding.set(key, [
      ...(evidenceByFinding.get(key) ?? []),
      json<Evidence>(row, 'data'),
    ]);
  }
  const findingsByRun = new Map<number, Finding[]>();
  for (const row of findingRows) {
    const key = integer(row, 'run_rowid');
    const finding = readFinding(row, evidenceByFinding.get(integer(row, 'id')) ?? []);
    findingsByRun.set(key, [...(findingsByRun.get(key) ?? []), finding]);
  }
  const runRows = db
    .prepare('SELECT * FROM detector_run WHERE page_rowid = ? ORDER BY position')
    .all(pageRowid);
  return runRows.map((row) => {
    const base = {
      detector: text(row, 'detector'),
      detectorVersion: text(row, 'detector_version'),
      criteria: json<string[]>(row, 'criteria'),
      startedAt: text(row, 'started_at'),
      durationMs: integer(row, 'duration_ms'),
    };
    const raw =
      text(row, 'outcome') === 'succeeded'
        ? {
            ...base,
            outcome: 'succeeded',
            result: {
              findings: findingsByRun.get(integer(row, 'id')) ?? [],
              notApplicable: json<string[]>(row, 'not_applicable'),
              warnings: json<string[]>(row, 'warnings'),
            },
          }
        : { ...base, outcome: 'failed', error: { message: text(row, 'error') } };
    const parsed = detectorRunSchema.safeParse(raw);
    if (!parsed.success) {
      throw new StoreCorruptError(
        `exécution « ${base.detector} » invalide : ${parsed.error.issues[0]?.message ?? ''}`,
      );
    }
    return parsed.data;
  });
}

/**
 * Verdicts stockés ; leurs constats sont ceux des exécutions réussies, rangés par critère dans l'ordre
 * des exécutions (comme l'agrégateur) ; les autres sont les constats non rattachés.
 */
function readAggregation(
  verdictRows: readonly Row[],
  runs: readonly DetectorRun[],
  warnings: string[],
): PageAggregation {
  const verdicts = verdictRows.map((row): CriterionVerdict => ({
    criterion: text(row, 'criterion'),
    proposedStatus: text(row, 'proposed_status') as ProposedStatus,
    findings: [],
    coveredBy: json<string[]>(row, 'covered_by'),
    failedDetectors: json<string[]>(row, 'failed_detectors'),
    notApplicableBy: json<string[]>(row, 'not_applicable_by'),
  }));
  const byCriterion = new Map(verdicts.map((verdict) => [verdict.criterion, verdict]));
  const unmapped: Finding[] = [];
  for (const run of runs) {
    if (run.outcome !== 'succeeded') continue;
    for (const finding of run.result.findings) {
      const verdict = byCriterion.get(finding.criterion);
      if (verdict === undefined) unmapped.push(finding);
      else verdict.findings.push(finding);
    }
  }
  return { verdicts, unmapped, warnings };
}

function readFinalStatuses(verdictRows: readonly Row[]): StoredPage['finalStatuses'] {
  const finals: Record<string, FinalVerdict> = {};
  for (const row of verdictRows) {
    const status = optionalText(row, 'final_status');
    if (status !== null) {
      finals[text(row, 'criterion')] = { status: status as FinalStatus, at: text(row, 'final_at') };
    }
  }
  return finals;
}

function readPlanned(row: Row): PlannedPage {
  return {
    url: text(row, 'url'),
    ...optional('label', optionalText(row, 'label')),
    ...(optionalText(row, 'type') === null ? {} : { type: text(row, 'type') as PageType }),
    ...optional('group', optionalText(row, 'page_group')),
  };
}

function readPage(db: DatabaseSync, row: Row): StoredPage {
  const planned = readPlanned(row);
  const pageId = text(row, 'page_id');
  const error = optionalJson<CollectError>(row, 'error');
  if (error !== null) {
    return {
      id: pageId,
      planned,
      audit: { ok: false, requestedUrl: text(row, 'requested_url'), error },
      finalStatuses: {},
    };
  }
  const rowid = integer(row, 'id');
  const runs = readRuns(db, rowid);
  const verdictRows = db
    .prepare('SELECT * FROM criterion_verdict WHERE page_rowid = ? ORDER BY position')
    .all(rowid);
  const audit: StoredPageAudit = {
    ok: true,
    snapshot: {
      requestedUrl: text(row, 'requested_url'),
      finalUrl: text(row, 'final_url'),
      status: integer(row, 'http_status'),
      contentType: optionalText(row, 'content_type'),
      doctype: optionalJson<PageSnapshot['doctype']>(row, 'doctype'),
      lang: optionalText(row, 'lang'),
      title: optionalText(row, 'title'),
      viewport: json<PageSnapshot['viewport']>(row, 'viewport'),
      browser: json<PageSnapshot['browser']>(row, 'browser'),
      collectedAt: text(row, 'collected_at'),
      durationMs: integer(row, 'duration_ms'),
      warnings: json<string[]>(row, 'warnings'),
      domRef: text(row, 'dom_ref'),
      screenshotRef: text(row, 'screenshot_ref'),
    },
    runs,
    aggregation: readAggregation(verdictRows, runs, json<string[]>(row, 'aggregation_warnings')),
  };
  return { id: pageId, planned, audit, finalStatuses: readFinalStatuses(verdictRows) };
}

const SUMMARY_SQL = `
  SELECT a.id, a.name, a.auditor, a.created_at, a.finished_at, a.status, a.rgaa_version,
    json_array_length(a.plan, '$.pages') AS page_count,
    coalesce(sum(p.id IS NOT NULL AND p.error IS NULL), 0) AS audited_pages,
    coalesce(sum(p.error IS NOT NULL), 0) AS failed_pages,
    coalesce(sum((SELECT count(*) FROM criterion_verdict v WHERE v.page_rowid = p.id)), 0)
      AS verdict_count,
    coalesce(sum((SELECT count(*) FROM criterion_verdict v
      WHERE v.page_rowid = p.id AND v.final_status IS NOT NULL)), 0) AS decided_count
  FROM audit a LEFT JOIN page p ON p.audit_id = a.id`;

function readSummary(row: Row): StoredAuditSummary {
  return {
    id: text(row, 'id'),
    name: optionalText(row, 'name'),
    auditor: optionalText(row, 'auditor'),
    createdAt: text(row, 'created_at'),
    status: text(row, 'status') as AuditStatus,
    rgaaVersion: text(row, 'rgaa_version'),
    pageCount: integer(row, 'page_count'),
    auditedPages: integer(row, 'audited_pages'),
    failedPages: integer(row, 'failed_pages'),
    verdictCount: integer(row, 'verdict_count'),
    decidedCount: integer(row, 'decided_count'),
    finishedAt: optionalText(row, 'finished_at'),
  };
}

function readDecision(row: Row): DecisionRecord {
  return {
    auditId: text(row, 'audit_id'),
    pageId: text(row, 'page_id'),
    criterion: text(row, 'criterion'),
    at: text(row, 'at'),
    from: optionalText(row, 'from_status') as FinalStatus | null,
    to: optionalText(row, 'to_status') as FinalStatus | null,
    reason: optionalText(row, 'reason'),
    author: optionalText(row, 'author'),
    origin: text(row, 'origin') as DecisionOrigin,
  };
}

function getAudit(db: DatabaseSync, auditId: string): StoredAudit | null {
  const row = db.prepare('SELECT * FROM audit WHERE id = ?').get(auditId);
  if (row === undefined) return null;
  const pages = db
    .prepare('SELECT * FROM page WHERE audit_id = ? ORDER BY position')
    .all(auditId)
    .map((pageRow) => readPage(db, pageRow));
  const rgaaVersion = text(row, 'rgaa_version');
  if (rgaaVersion !== '4.1.2')
    throw new StoreCorruptError(`version du RGAA inconnue : ${rgaaVersion}.`);
  return {
    id: auditId,
    name: optionalText(row, 'name'),
    auditor: optionalText(row, 'auditor'),
    useAi: integer(row, 'use_ai') === 1,
    createdAt: text(row, 'created_at'),
    status: text(row, 'status') as AuditStatus,
    finishedAt: optionalText(row, 'finished_at'),
    engine: { name: text(row, 'engine_name'), version: text(row, 'engine_version') },
    rgaaVersion,
    ai: optionalJson<ReportAi>(row, 'ai'),
    plan: json<AuditPlan>(row, 'plan'),
    pages,
    aggregation: aggregateSample(
      pages.map((page) => ({
        id: page.id,
        aggregation: page.audit.ok ? page.audit.aggregation : null,
      })),
      loadRgaaReferential(rgaaVersion),
    ),
    warnings: json<string[]>(row, 'warnings'),
  };
}

function recordDecision(db: DatabaseSync, input: DecisionInput, at: string): DecisionRecord {
  const { auditId, pageId, criterion, to } = input;
  return transaction(db, () => {
    const verdict = db
      .prepare(
        `SELECT v.id, v.final_status FROM criterion_verdict v JOIN page p ON v.page_rowid = p.id
         WHERE p.audit_id = ? AND p.page_id = ? AND v.criterion = ?`,
      )
      .get(auditId, pageId, criterion);
    if (verdict === undefined) throw new UnknownVerdictError(auditId, pageId, criterion);
    const from = optionalText(verdict, 'final_status') as FinalStatus | null;
    if (from === to) throw new NoopDecisionError(from);
    const reason =
      input.reason === undefined ? null : truncateExcerpt(input.reason, MAX_REASON_LENGTH);
    const author =
      input.author === undefined ? null : truncateExcerpt(input.author, MAX_AUTHOR_LENGTH);
    const verdictId = integer(verdict, 'id');
    db.prepare(
      `INSERT INTO decision (verdict_rowid, at, from_status, to_status, reason, author)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(verdictId, at, from, to, reason, author);
    // `final_at` : date de la dernière décision (lue seulement avec un statut final).
    db.prepare('UPDATE criterion_verdict SET final_status = ?, final_at = ? WHERE id = ?').run(
      to,
      at,
      verdictId,
    );
    return { auditId, pageId, criterion, at, from, to, reason, author, origin: 'manual' };
  });
}

function listDecisions(
  db: DatabaseSync,
  auditId: string,
  pageId?: string,
  criterion?: string,
): DecisionRecord[] {
  return db
    .prepare(
      `SELECT p.audit_id, p.page_id, v.criterion, d.at, d.from_status, d.to_status, d.reason, d.author,
         d.origin
       FROM decision d JOIN criterion_verdict v ON d.verdict_rowid = v.id JOIN page p ON v.page_rowid = p.id
       WHERE p.audit_id = $audit
         AND ($page IS NULL OR p.page_id = $page)
         AND ($criterion IS NULL OR v.criterion = $criterion)
       ORDER BY d.id`,
    )
    .all({ audit: auditId, page: pageId ?? null, criterion: criterion ?? null })
    .map(readDecision);
}

// --- Brouillons et lancements (spec 5.2, §4.2) ---

/** Message d'un lancement sans battement de cœur depuis `RUN_STALE_AFTER_MS`. */
const STALE_RUN_MESSAGE = 'Le processus de l’audit s’est arrêté sans prévenir.';

/** État de l'audit ; inconnu : `UnknownAuditError`. */
function statusOf(db: DatabaseSync, auditId: string): AuditStatus {
  const row = db.prepare('SELECT status FROM audit WHERE id = ?').get(auditId);
  if (row === undefined) throw new UnknownAuditError(auditId);
  return text(row, 'status') as AuditStatus;
}

/** Refuse l'opération si l'état de l'audit n'est pas parmi `allowed`. */
function requireStatus(
  db: DatabaseSync,
  auditId: string,
  allowed: readonly AuditStatus[],
  action: string,
): void {
  const status = statusOf(db, auditId);
  if (!allowed.includes(status)) throw new AuditStateError(auditId, status, action);
}

function readRun(row: Row): AuditRun {
  return {
    auditId: text(row, 'audit_id'),
    number: integer(row, 'number'),
    startedAt: text(row, 'started_at'),
    finishedAt: optionalText(row, 'finished_at'),
    pid: row['pid'] === null ? null : integer(row, 'pid'),
    heartbeatAt: text(row, 'heartbeat_at'),
    position: integer(row, 'position'),
    total: integer(row, 'total'),
    url: optionalText(row, 'url'),
    outcome: text(row, 'outcome') as RunOutcome,
    message: optionalText(row, 'message'),
  };
}

function getRun(db: DatabaseSync, auditId: string): AuditRun | null {
  const row = db
    .prepare('SELECT * FROM audit_run WHERE audit_id = ? ORDER BY number DESC LIMIT 1')
    .get(auditId);
  return row === undefined ? null : readRun(row);
}

function updateDraft(db: DatabaseSync, auditId: string, update: DraftUpdate): void {
  transaction(db, () => {
    requireStatus(db, auditId, ['draft', 'interrupted'], 'modifier');
    db.prepare('UPDATE audit SET name = ?, auditor = ?, plan = ?, use_ai = ? WHERE id = ?').run(
      update.name,
      update.auditor ?? null,
      toJson(update.plan),
      update.useAi ? 1 : 0,
      auditId,
    );
  });
}

function deleteDraft(db: DatabaseSync, auditId: string): void {
  transaction(db, () => {
    requireStatus(db, auditId, ['draft'], 'supprimer');
    db.prepare('DELETE FROM audit WHERE id = ?').run(auditId);
  });
}

function startRun(db: DatabaseSync, auditId: string, pid: number | null, at: string): AuditRun {
  return transaction(db, () => {
    requireStatus(db, auditId, ['draft', 'interrupted'], 'lancer');
    const running = db.prepare("SELECT id FROM audit WHERE status = 'running' LIMIT 1").get();
    if (running !== undefined) throw new RunInProgressError(text(running, 'id'));
    db.prepare("UPDATE audit SET status = 'running' WHERE id = ?").run(auditId);
    db.prepare(
      `INSERT INTO audit_run (audit_id, number, started_at, pid, heartbeat_at, position, total, outcome)
       SELECT ?1, coalesce((SELECT max(number) FROM audit_run WHERE audit_id = ?1), 0) + 1, ?2, ?3, ?2,
         0, json_array_length(plan, '$.pages'), 'running'
       FROM audit WHERE id = ?1`,
    ).run(auditId, at, pid);
    const run = getRun(db, auditId);
    if (run === null) throw new StoreCorruptError(`lancement de ${auditId} introuvable.`);
    return run;
  });
}

function heartbeat(db: DatabaseSync, auditId: string, at: string, progress?: RunProgress): void {
  transaction(db, () => {
    requireStatus(db, auditId, ['running'], 'signaler l’avancement de');
    db.prepare(
      `UPDATE audit_run SET heartbeat_at = $at,
         position = coalesce($position, position), total = coalesce($total, total),
         url = coalesce($url, url)
       WHERE audit_id = $audit AND outcome = 'running'`,
    ).run({
      at,
      audit: auditId,
      position: progress?.position ?? null,
      total: progress?.total ?? null,
      url: progress?.url ?? null,
    });
  });
}

/** Fin du lancement en cours : audit dans l'état `status`, lancement dans l'issue `outcome`. */
function finishRun(
  db: DatabaseSync,
  auditId: string,
  end: { status: AuditStatus; outcome: RunOutcome; message: string | null; at: string },
): void {
  db.prepare('UPDATE audit SET status = ? WHERE id = ?').run(end.status, auditId);
  db.prepare(
    `UPDATE audit_run SET outcome = ?, finished_at = ?, message = ?
     WHERE audit_id = ? AND outcome = 'running'`,
  ).run(end.outcome, end.at, end.message, auditId);
}

function failRun(
  db: DatabaseSync,
  auditId: string,
  failure: { message: string; cancelled?: boolean },
  at: string,
): void {
  transaction(db, () => {
    requireStatus(db, auditId, ['running'], 'arrêter');
    finishRun(db, auditId, {
      status: 'interrupted',
      outcome: failure.cancelled === true ? 'cancelled' : 'failed',
      message: failure.message,
      at,
    });
  });
}

function expireStaleRuns(db: DatabaseSync, now: Date): string[] {
  const cutoff = new Date(now.getTime() - RUN_STALE_AFTER_MS).toISOString();
  return transaction(db, () => {
    const ids = db
      .prepare(
        `SELECT r.audit_id FROM audit_run r JOIN audit a ON a.id = r.audit_id
         WHERE r.outcome = 'running' AND a.status = 'running' AND r.heartbeat_at < ?
         ORDER BY r.id`,
      )
      .all(cutoff)
      .map((row) => text(row, 'audit_id'));
    for (const id of ids) {
      finishRun(db, id, {
        status: 'interrupted',
        outcome: 'failed',
        message: STALE_RUN_MESSAGE,
        at: now.toISOString(),
      });
    }
    return ids;
  });
}

// --- Saisie de l'auditeur (spec 5.3, §5) ---

/** Page auditée d'un audit ; inconnue, non auditable (ou audit sans pages) : `UnknownVerdictError`. */
function auditedPageRow(db: DatabaseSync, auditId: string, pageId: string, criterion: string): Row {
  const row = db
    .prepare('SELECT * FROM page WHERE audit_id = ? AND page_id = ? AND error IS NULL')
    .get(auditId, pageId);
  if (row === undefined) throw new UnknownVerdictError(auditId, pageId, criterion);
  return row;
}

function reviewedPage(row: Row): ReviewedPage {
  return {
    id: text(row, 'page_id'),
    planned: readPlanned(row),
    finalUrl: text(row, 'final_url'),
    title: optionalText(row, 'title'),
    domRef: text(row, 'dom_ref'),
    screenshotRef: text(row, 'screenshot_ref'),
  };
}

/** Nombre de constats d'un niveau pour le critère du verdict (exécutions de sa page). */
const findingCountSql = (level: string) => `
  (SELECT count(*) FROM finding f JOIN detector_run r ON f.run_rowid = r.id
   WHERE r.page_rowid = v.page_rowid AND f.criterion = v.criterion AND f.level = '${level}')`;

function getPageReview(db: DatabaseSync, auditId: string, pageId: string): PageReview | null {
  const audit = db.prepare('SELECT name, status, created_at FROM audit WHERE id = ?').get(auditId);
  if (audit === undefined) return null;
  const page = auditedPageRow(db, auditId, pageId, '*');
  const criteria = db
    .prepare(
      `SELECT v.criterion, v.proposed_status, v.final_status, v.comment,
         ${findingCountSql('certain')} AS certain, ${findingCountSql('review')} AS review,
         ${findingCountSql('ai')} AS ai,
         (SELECT count(*) FROM non_conformity n WHERE n.verdict_rowid = v.id) AS nc_count,
         (SELECT count(*) FROM attachment a WHERE a.verdict_rowid = v.id) AS attachment_count
       FROM criterion_verdict v WHERE v.page_rowid = ? ORDER BY v.position`,
    )
    .all(integer(page, 'id'))
    .map((row) => ({
      criterion: text(row, 'criterion'),
      proposedStatus: text(row, 'proposed_status') as ProposedStatus,
      finalStatus: optionalText(row, 'final_status') as FinalStatus | null,
      findings: {
        certain: integer(row, 'certain'),
        review: integer(row, 'review'),
        ai: integer(row, 'ai'),
      },
      nonConformityCount: integer(row, 'nc_count'),
      hasComment: optionalText(row, 'comment') !== null,
      attachmentCount: integer(row, 'attachment_count'),
    }));
  return {
    auditId,
    auditName: optionalText(audit, 'name'),
    auditCreatedAt: text(audit, 'created_at'),
    auditStatus: text(audit, 'status') as AuditStatus,
    page: reviewedPage(page),
    criteria,
    decidedCount: criteria.filter((row) => row.finalStatus !== null).length,
    unmappedCount: unmappedCount(db, integer(page, 'id')),
  };
}

function readNonConformity(row: Row): NonConformity {
  return {
    description: text(row, 'description'),
    recommendation: optionalText(row, 'recommendation'),
    impact: optionalText(row, 'impact') as UserImpact | null,
    quickWin: integer(row, 'quick_win') === 1,
    source: optionalText(row, 'source'),
  };
}

function readNonConformities(db: DatabaseSync, verdictRowid: number): NonConformity[] {
  return db
    .prepare('SELECT * FROM non_conformity WHERE verdict_rowid = ? ORDER BY position')
    .all(verdictRowid)
    .map(readNonConformity);
}

function getCriterionReview(
  db: DatabaseSync,
  auditId: string,
  pageId: string,
  criterion: string,
): CriterionReview | null {
  const audit = db.prepare('SELECT name, status, created_at FROM audit WHERE id = ?').get(auditId);
  if (audit === undefined) return null;
  const page = auditedPageRow(db, auditId, pageId, criterion);
  const pageRowid = integer(page, 'id');
  const row = db
    .prepare('SELECT * FROM criterion_verdict WHERE page_rowid = ? AND criterion = ?')
    .get(pageRowid, criterion);
  if (row === undefined) throw new UnknownVerdictError(auditId, pageId, criterion);
  const [verdict] = readAggregation([row], readRuns(db, pageRowid), []).verdicts;
  if (verdict === undefined) throw new StoreCorruptError(`verdict ${criterion} illisible.`);
  return {
    auditId,
    auditName: optionalText(audit, 'name'),
    auditCreatedAt: text(audit, 'created_at'),
    auditStatus: text(audit, 'status') as AuditStatus,
    page: reviewedPage(page),
    verdict,
    finalStatus: optionalText(row, 'final_status') as FinalStatus | null,
    comment: optionalText(row, 'comment'),
    nonConformities: readNonConformities(db, integer(row, 'id')),
    revision: integer(row, 'revision'),
    updatedAt: optionalText(row, 'updated_at'),
    decisions: listDecisions(db, auditId, pageId, criterion),
    attachments: readAttachments(db, 'a.verdict_rowid = ?', integer(row, 'id')),
  };
}

/** Limites de la saisie (spec 5.3, §4) : le formulaire les contrôle, la base les garantit. */
function checkReviewLimits(input: ReviewInput): void {
  const { comment, nonConformities } = input;
  if (comment !== null && comment.length > REVIEW_LIMITS.comment) {
    throw new ReviewLimitError(`commentaire de plus de ${REVIEW_LIMITS.comment} caractères.`);
  }
  if (nonConformities.length > REVIEW_LIMITS.nonConformities) {
    throw new ReviewLimitError(`plus de ${REVIEW_LIMITS.nonConformities} non-conformités.`);
  }
  for (const [index, nc] of nonConformities.entries()) {
    const which = `non-conformité ${index + 1}`;
    if (nc.description.trim() === '') throw new ReviewLimitError(`${which} sans description.`);
    if (nc.description.length > REVIEW_LIMITS.description) {
      throw new ReviewLimitError(`${which} : description trop longue.`);
    }
    if ((nc.recommendation?.length ?? 0) > REVIEW_LIMITS.recommendation) {
      throw new ReviewLimitError(`${which} : recommandation trop longue.`);
    }
    if (nc.impact !== null && !USER_IMPACTS.includes(nc.impact)) {
      throw new ReviewLimitError(`${which} : impact inconnu.`);
    }
  }
}

function saveReview(db: DatabaseSync, input: ReviewInput, at: string): ReviewSaved {
  const { auditId, pageId, criterion } = input;
  return transaction(db, () => {
    const status = statusOf(db, auditId);
    if (status !== 'review') throw new AuditStateError(auditId, status, 'saisir');
    const verdict = db
      .prepare(
        `SELECT v.id, v.final_status, v.revision FROM criterion_verdict v
         JOIN page p ON v.page_rowid = p.id
         WHERE p.audit_id = ? AND p.page_id = ? AND v.criterion = ?`,
      )
      .get(auditId, pageId, criterion);
    if (verdict === undefined) throw new UnknownVerdictError(auditId, pageId, criterion);
    checkReviewLimits(input);
    const revision = integer(verdict, 'revision');
    if (revision !== input.revision) throw new ReviewConflictError(revision);
    const verdictId = integer(verdict, 'id');
    const from = optionalText(verdict, 'final_status') as FinalStatus | null;
    let decision: DecisionRecord | null = null;
    if (from !== input.status) {
      const auditor = db.prepare('SELECT auditor FROM audit WHERE id = ?').get(auditId);
      const reason =
        input.reason === undefined ? null : truncateExcerpt(input.reason, MAX_REASON_LENGTH);
      const author = auditor === undefined ? null : optionalText(auditor, 'auditor');
      db.prepare(
        `INSERT INTO decision (verdict_rowid, at, from_status, to_status, reason, author, origin)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(verdictId, at, from, input.status, reason, author, input.origin);
      db.prepare('UPDATE criterion_verdict SET final_status = ?, final_at = ? WHERE id = ?').run(
        input.status,
        at,
        verdictId,
      );
      decision = {
        auditId,
        pageId,
        criterion,
        at,
        from,
        to: input.status,
        reason,
        author,
        origin: input.origin,
      };
    }
    db.prepare(
      'UPDATE criterion_verdict SET comment = ?, revision = ?, updated_at = ? WHERE id = ?',
    ).run(input.comment, revision + 1, at, verdictId);
    db.prepare('DELETE FROM non_conformity WHERE verdict_rowid = ?').run(verdictId);
    const insert = db.prepare(
      `INSERT INTO non_conformity
         (verdict_rowid, position, description, recommendation, impact, quick_win, source)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const [position, nc] of input.nonConformities.entries()) {
      insert.run(
        verdictId,
        position,
        nc.description,
        nc.recommendation,
        nc.impact,
        nc.quickWin ? 1 : 0,
        nc.source,
      );
    }
    return { revision: revision + 1, decision };
  });
}

/** Ouvre (ou crée) la base d'audits ; `':memory:'` pour les tests. */
export function openSqliteAuditRepository(
  file: string,
  options: SqliteRepositoryOptions = {},
): AuditRepository {
  const db = openDatabase(file);
  const now = options.now ?? (() => new Date());
  const summaryOf = (auditId: string): StoredAuditSummary => {
    const row = db.prepare(`${SUMMARY_SQL} WHERE a.id = ? GROUP BY a.id`).get(auditId);
    if (row === undefined) throw new StoreCorruptError(`audit ${auditId} introuvable.`);
    return readSummary(row);
  };

  return {
    async saveAudit(input) {
      // Avant tout fichier : un identifiant pris ne doit rien écrire dans l'entrepôt.
      if (db.prepare('SELECT 1 FROM audit WHERE id = ?').get(input.id) !== undefined) {
        throw new AuditExistsError(input.id);
      }
      await writeSnapshots(input.audit.pages, input.artifacts);
      transaction(db, () => {
        insertAudit(db, input, now().toISOString());
      });
      return summaryOf(input.id);
    },
    getAudit: (auditId) => getAudit(db, auditId),
    listAudits: () =>
      db
        .prepare(`${SUMMARY_SQL} GROUP BY a.id ORDER BY a.created_at DESC, a.rowid DESC`)
        .all()
        .map(readSummary),
    recordDecision: (input) => recordDecision(db, input, now().toISOString()),
    listDecisions: (auditId, pageId, criterion) => listDecisions(db, auditId, pageId, criterion),
    createDraft(input: DraftInput) {
      transaction(db, () => {
        if (db.prepare('SELECT 1 FROM audit WHERE id = ?').get(input.id) !== undefined) {
          throw new AuditExistsError(input.id);
        }
        insertAuditRow(db, {
          id: input.id,
          createdAt: now().toISOString(),
          name: input.name,
          auditor: input.auditor ?? null,
          status: 'draft',
          info: input.info,
          plan: input.plan,
          useAi: input.useAi,
        });
      });
      return summaryOf(input.id);
    },
    updateDraft(auditId, update) {
      updateDraft(db, auditId, update);
      return summaryOf(auditId);
    },
    deleteDraft: (auditId) => deleteDraft(db, auditId),
    startRun: (auditId, { pid }) => startRun(db, auditId, pid, now().toISOString()),
    heartbeat: (auditId, progress) => heartbeat(db, auditId, now().toISOString(), progress),
    async completeRun(auditId, input: CompleteRunInput) {
      // Avant tout fichier : rien n'est écrit pour un audit qui n'est pas en cours.
      requireStatus(db, auditId, ['running'], 'terminer');
      await writeSnapshots(input.audit.pages, input.artifacts);
      transaction(db, () => {
        requireStatus(db, auditId, ['running'], 'terminer');
        insertResults(db, auditId, input.audit, input.info);
        finishRun(db, auditId, {
          status: 'review',
          outcome: 'succeeded',
          message: null,
          at: now().toISOString(),
        });
      });
      return summaryOf(auditId);
    },
    failRun: (auditId, failure) => failRun(db, auditId, failure, now().toISOString()),
    getRun: (auditId) => getRun(db, auditId),
    expireStaleRuns: () => expireStaleRuns(db, now()),
    getPageReview: (auditId, pageId) => getPageReview(db, auditId, pageId),
    getCriterionReview: (auditId, pageId, criterion) =>
      getCriterionReview(db, auditId, pageId, criterion),
    saveReview: (input) => saveReview(db, input, now().toISOString()),
    getUnmappedReview: (auditId, pageId) => getUnmappedReview(db, auditId, pageId),
    isAuditArtifact: (auditId, key) => isAuditArtifact(db, auditId, key),
    listAttachments: (auditId, pageId, criterion) =>
      readAttachments(db, 'a.verdict_rowid = ?', verdictRowid(db, auditId, pageId, criterion)),
    addAttachment: (input) => addAttachment(db, input, now().toISOString()),
    getAttachment: (auditId, attachmentId) => getAttachment(db, auditId, attachmentId),
    deleteAttachment: (auditId, attachmentId) => deleteAttachment(db, auditId, attachmentId),
    finishAudit(auditId) {
      finishAudit(db, auditId, now().toISOString());
      return summaryOf(auditId);
    },
    reopenAudit(auditId) {
      transaction(db, () => {
        requireStatus(db, auditId, ['done'], 'reprendre');
        db.prepare("UPDATE audit SET status = 'review', finished_at = NULL WHERE id = ?").run(
          auditId,
        );
      });
      return summaryOf(auditId);
    },
    getAuditReport: (auditId) => getAuditReport(db, auditId),
    getStatement: (auditId) => getStatement(db, auditId),
    saveStatement: (input) => saveStatement(db, input, now().toISOString()),
    findStatementForSite: (siteUrl) => findStatementForSite(db, siteUrl),
    close: () => db.close(),
  };
}

// --- Fin d'audit et rapport (spec 5.5, §4) ---

/** Fin d'audit : état `review`, au moins une page auditée, aucun critère non testé. */
function finishAudit(db: DatabaseSync, auditId: string, at: string): void {
  transaction(db, () => {
    requireStatus(db, auditId, ['review'], 'terminer la relecture');
    const pages = db
      .prepare(
        `SELECT p.page_id,
           (SELECT count(*) FROM criterion_verdict v
            WHERE v.page_rowid = p.id AND v.final_status IS NULL) AS not_tested
         FROM page p WHERE p.audit_id = ? AND p.error IS NULL ORDER BY p.position`,
      )
      .all(auditId)
      .map((row) => ({ id: text(row, 'page_id'), notTested: integer(row, 'not_tested') }));
    if (pages.length === 0 || pages.some((page) => page.notTested > 0)) {
      throw new AuditIncompleteError(auditId, pages);
    }
    db.prepare("UPDATE audit SET status = 'done', finished_at = ? WHERE id = ?").run(at, auditId);
  });
}

/** Décisions de l'auditeur sur les critères d'une page, dans l'ordre du référentiel. */
function reportCriteria(db: DatabaseSync, pageRowid: number): AuditReportCriterion[] {
  const nonConformities = new Map<number, NonConformity[]>();
  for (const row of db
    .prepare(
      `SELECT n.* FROM non_conformity n JOIN criterion_verdict v ON n.verdict_rowid = v.id
       WHERE v.page_rowid = ? ORDER BY n.verdict_rowid, n.position`,
    )
    .all(pageRowid)) {
    const verdictId = integer(row, 'verdict_rowid');
    const list = nonConformities.get(verdictId) ?? [];
    list.push(readNonConformity(row));
    nonConformities.set(verdictId, list);
  }
  const attachments = new Map<string, Attachment[]>();
  for (const attachment of readAttachments(db, 'v.page_rowid = ?', pageRowid)) {
    const list = attachments.get(attachment.criterion) ?? [];
    list.push(attachment);
    attachments.set(attachment.criterion, list);
  }
  return db
    .prepare(
      `SELECT id, criterion, final_status, comment FROM criterion_verdict
       WHERE page_rowid = ? ORDER BY position`,
    )
    .all(pageRowid)
    .map((row) => {
      const criterion = text(row, 'criterion');
      return {
        criterion,
        finalStatus: optionalText(row, 'final_status') as FinalStatus | null,
        comment: optionalText(row, 'comment'),
        nonConformities: nonConformities.get(integer(row, 'id')) ?? [],
        attachments: attachments.get(criterion) ?? [],
      };
    });
}

function getAuditReport(db: DatabaseSync, auditId: string): AuditReport | null {
  const row = db.prepare('SELECT * FROM audit WHERE id = ?').get(auditId);
  if (row === undefined) return null;
  const pages = db
    .prepare('SELECT * FROM page WHERE audit_id = ? ORDER BY position')
    .all(auditId)
    .map((pageRow): AuditReportPage => {
      const base = { id: text(pageRow, 'page_id'), planned: readPlanned(pageRow) };
      const error = optionalJson<CollectError>(pageRow, 'error');
      if (error !== null) return { ...base, audited: false, error };
      return {
        ...base,
        audited: true,
        finalUrl: text(pageRow, 'final_url'),
        title: optionalText(pageRow, 'title'),
        criteria: reportCriteria(db, integer(pageRow, 'id')),
      };
    });
  return {
    id: auditId,
    name: optionalText(row, 'name'),
    auditor: optionalText(row, 'auditor'),
    createdAt: text(row, 'created_at'),
    finishedAt: optionalText(row, 'finished_at'),
    status: text(row, 'status') as AuditStatus,
    rgaaVersion: text(row, 'rgaa_version'),
    engine: { name: text(row, 'engine_name'), version: text(row, 'engine_version') },
    pages,
  };
}

// --- Preuves (spec 5.4) ---

/** Constats de la page dont le critère n'a pas de verdict (`?` ou hors référentiel). */
function unmappedCount(db: DatabaseSync, pageRowid: number): number {
  const row = db
    .prepare(
      `SELECT count(*) AS n FROM finding f JOIN detector_run r ON f.run_rowid = r.id
       WHERE r.page_rowid = ? AND NOT EXISTS (
         SELECT 1 FROM criterion_verdict v WHERE v.page_rowid = r.page_rowid AND v.criterion = f.criterion)`,
    )
    .get(pageRowid);
  return row === undefined ? 0 : integer(row, 'n');
}

function getUnmappedReview(
  db: DatabaseSync,
  auditId: string,
  pageId: string,
): UnmappedReview | null {
  const audit = db.prepare('SELECT name, status, created_at FROM audit WHERE id = ?').get(auditId);
  if (audit === undefined) return null;
  const page = auditedPageRow(db, auditId, pageId, '?');
  const pageRowid = integer(page, 'id');
  const verdictRows = db
    .prepare('SELECT * FROM criterion_verdict WHERE page_rowid = ? ORDER BY position')
    .all(pageRowid);
  return {
    auditId,
    auditName: optionalText(audit, 'name'),
    auditCreatedAt: text(audit, 'created_at'),
    auditStatus: text(audit, 'status') as AuditStatus,
    page: reviewedPage(page),
    findings: readAggregation(verdictRows, readRuns(db, pageRowid), []).unmapped,
  };
}

/**
 * Clé citée par une preuve `screenshot` ou par l'instantané d'une page de l'audit. Seule une preuve
 * `screenshot` a un champ `ref` (schéma `evidenceSchema`).
 */
function isAuditArtifact(db: DatabaseSync, auditId: string, key: string): boolean {
  const row = db
    .prepare(
      `SELECT EXISTS (
         SELECT 1 FROM page p WHERE p.audit_id = ?1 AND (p.dom_ref = ?2 OR p.screenshot_ref = ?2)
       ) OR EXISTS (
         SELECT 1 FROM evidence e
         JOIN finding f ON e.finding_rowid = f.id
         JOIN detector_run r ON f.run_rowid = r.id
         JOIN page p ON r.page_rowid = p.id
         WHERE p.audit_id = ?1 AND e.data ->> '$.ref' = ?2
       ) AS cited`,
    )
    .get(auditId, key);
  return row !== undefined && integer(row, 'cited') === 1;
}

/** Rang du verdict (page auditée, critère du référentiel) ; `UnknownVerdictError` sinon. */
function verdictRowid(
  db: DatabaseSync,
  auditId: string,
  pageId: string,
  criterion: string,
): number {
  const row = db
    .prepare(
      `SELECT v.id FROM criterion_verdict v JOIN page p ON v.page_rowid = p.id
       WHERE p.audit_id = ? AND p.page_id = ? AND v.criterion = ?`,
    )
    .get(auditId, pageId, criterion);
  if (row === undefined) throw new UnknownVerdictError(auditId, pageId, criterion);
  return integer(row, 'id');
}

const ATTACHMENT_SELECT = `
  SELECT a.*, p.page_id, v.criterion FROM attachment a
  JOIN criterion_verdict v ON a.verdict_rowid = v.id
  JOIN page p ON v.page_rowid = p.id`;

function readAttachment(row: Row): Attachment {
  return {
    id: integer(row, 'id'),
    pageId: text(row, 'page_id'),
    criterion: text(row, 'criterion'),
    file: text(row, 'file'),
    mediaType: text(row, 'media_type') as AttachmentMediaType,
    size: integer(row, 'size'),
    caption: text(row, 'caption'),
    createdAt: text(row, 'created_at'),
  };
}

function readAttachments(
  db: DatabaseSync,
  where: string,
  ...values: SQLInputValue[]
): Attachment[] {
  return db
    .prepare(`${ATTACHMENT_SELECT} WHERE ${where} ORDER BY a.id`)
    .all(...values)
    .map(readAttachment);
}

function getAttachment(db: DatabaseSync, auditId: string, attachmentId: number): Attachment | null {
  const [attachment] = readAttachments(db, 'p.audit_id = ? AND a.id = ?', auditId, attachmentId);
  return attachment ?? null;
}

function addAttachment(db: DatabaseSync, input: AttachmentInput, at: string): Attachment {
  const { auditId, pageId, criterion } = input;
  return transaction(db, () => {
    const status = statusOf(db, auditId);
    if (status !== 'review') throw new AuditStateError(auditId, status, 'joindre une image');
    const verdictId = verdictRowid(db, auditId, pageId, criterion);
    if (input.caption.trim() === '') throw new ReviewLimitError('légende vide.');
    if (input.caption.length > ATTACHMENT_LIMITS.caption) {
      throw new ReviewLimitError(`légende de plus de ${ATTACHMENT_LIMITS.caption} caractères.`);
    }
    const count = db
      .prepare('SELECT count(*) AS n FROM attachment WHERE verdict_rowid = ?')
      .get(verdictId);
    if (count !== undefined && integer(count, 'n') >= ATTACHMENT_LIMITS.perCriterion) {
      throw new AttachmentLimitError(ATTACHMENT_LIMITS.perCriterion);
    }
    const result = db
      .prepare(
        `INSERT INTO attachment (verdict_rowid, file, media_type, size, caption, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(verdictId, input.file, input.mediaType, input.size, input.caption, at);
    return {
      id: Number(result.lastInsertRowid),
      pageId,
      criterion,
      file: input.file,
      mediaType: input.mediaType,
      size: input.size,
      caption: input.caption,
      createdAt: at,
    };
  });
}

function deleteAttachment(db: DatabaseSync, auditId: string, attachmentId: number): Attachment {
  return transaction(db, () => {
    const attachment = getAttachment(db, auditId, attachmentId);
    if (attachment === null) throw new UnknownAttachmentError(auditId, attachmentId);
    const status = statusOf(db, auditId);
    if (status !== 'review') throw new AuditStateError(auditId, status, 'supprimer une image');
    db.prepare('DELETE FROM attachment WHERE id = ?').run(attachmentId);
    return attachment;
  });
}

/** Saisie validée à la lecture : base modifiée hors de l'outil → `StoreCorruptError`. */
function readStatement(row: Row): StoredStatement {
  const auditId = text(row, 'audit_id');
  const parsed = statementFieldsSchema.safeParse(json(row, 'fields'));
  if (!parsed.success) {
    throw new StoreCorruptError(
      `déclaration de ${auditId} invalide : ${parsed.error.issues[0]?.message ?? ''}`,
    );
  }
  return {
    auditId,
    revision: integer(row, 'revision'),
    fields: parsed.data,
    updatedAt: text(row, 'updated_at'),
  };
}

function getStatement(db: DatabaseSync, auditId: string): StoredStatement | null {
  const row = db.prepare('SELECT * FROM statement WHERE audit_id = ?').get(auditId);
  return row === undefined ? null : readStatement(row);
}

function saveStatement(db: DatabaseSync, input: StatementInput, at: string): StoredStatement {
  const { auditId, fields } = input;
  return transaction(db, () => {
    const status = statusOf(db, auditId);
    if (status !== 'done')
      throw new AuditStateError(auditId, status, 'enregistrer la déclaration de');
    const [issue] = checkStatementFields(fields);
    if (issue !== undefined) throw new ReviewLimitError(`${issue.field} : ${issue.message}`);
    const row = db.prepare('SELECT revision FROM statement WHERE audit_id = ?').get(auditId);
    const current = row === undefined ? 0 : integer(row, 'revision');
    if (input.revision !== current) throw new StatementConflictError(current);
    const revision = current + 1;
    db.prepare(
      `INSERT INTO statement (audit_id, fields, revision, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (audit_id) DO UPDATE SET
         fields = excluded.fields, revision = excluded.revision, updated_at = excluded.updated_at`,
    ).run(auditId, JSON.stringify(fields), revision, at);
    return { auditId, revision, fields, updatedAt: at };
  });
}

/** Adresse normalisée (casse de l'hôte, barre finale) ; `null` si elle n'en est pas une. */
const siteKey = (url: string): string | null =>
  URL.canParse(url) ? new URL(url).href.replace(/\/$/, '') : null;

function findStatementForSite(db: DatabaseSync, siteUrl: string): StoredStatement | null {
  const key = siteKey(siteUrl);
  if (key === null) return null;
  const statements = db
    .prepare('SELECT * FROM statement ORDER BY updated_at DESC')
    .all()
    .map(readStatement);
  return statements.find((statement) => siteKey(statement.fields.siteUrl) === key) ?? null;
}
