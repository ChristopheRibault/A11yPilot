import type { CriterionVerdict, PageAggregation } from '../aggregate/index.ts';
import type { ArtifactStore } from '../artifacts/index.ts';
import type { CollectError, PageSnapshot } from '../collect/index.ts';
import type { CriterionId, DetectorRun, Finding, ProposedStatus } from '../model/index.ts';
import type { ReportAi, ReportInfo } from '../report/index.ts';
import type { AuditPlan, PlannedPage, SampleAggregation, SampleAudit } from '../sample/index.ts';
import type { StatementFields } from '../statement/fields.ts';

/** Nom de la base dans un dossier de données (CLI `--data`, application `A11Y_DATA_DIR`). */
export const AUDIT_DATABASE_FILE = 'audits.db';

/** Statut final décidé par l'auditeur (spec 4.3, §6) ; absent : pas encore décidé. */
export type FinalStatus = 'C' | 'NC' | 'NA';

/**
 * État d'un audit (spec 5.2, §4) : `draft` créé dans l'application, pas lancé ; `running` moteur en
 * cours ; `interrupted` échec, arrêt ou processus disparu ; `review` résultats enregistrés, en relecture ;
 * `done` relecture terminée (5.5).
 */
export type AuditStatus = 'draft' | 'running' | 'interrupted' | 'review' | 'done';

export const AUDIT_STATUSES: readonly AuditStatus[] = [
  'draft',
  'running',
  'interrupted',
  'review',
  'done',
];

/** Délai sans battement de cœur au-delà duquel un lancement est considéré comme mort (spec 5.2, §5.3). */
export const RUN_STALE_AFTER_MS = 120_000;

export interface SavedAuditInput {
  /** UUID tiré avant le lancement : nom du dossier des preuves de l'audit. */
  id: string;
  name?: string;
  auditor?: string;
  audit: SampleAudit;
  /** Moteur, référentiel, IA : comme pour les rapports JSON. */
  info: ReportInfo;
  /** Entrepôt de l'audit : DOM rendu et capture pleine page y sont écrits (`page-n/snapshot/…`). */
  artifacts: ArtifactStore;
}

export interface StoredAuditSummary {
  id: string;
  name: string | null;
  auditor: string | null;
  /** Date ISO 8601 de l'enregistrement. */
  createdAt: string;
  status: AuditStatus;
  rgaaVersion: string;
  /** Pages du plan (brouillon compris). */
  pageCount: number;
  auditedPages: number;
  failedPages: number;
  /** Critères à décider : un par critère du référentiel et par page auditable (spec 5.1, §5). */
  verdictCount: number;
  /** Statuts finaux posés. */
  decidedCount: number;
  /** Date ISO 8601 de la dernière fin d'audit (spec 5.5, §4.2) ; `null` hors de l'état `done`. */
  finishedAt: string | null;
}

/** Instantané sans DOM ni capture, remplacés par leurs références dans l'entrepôt de l'audit. */
export type StoredSnapshot = Omit<PageSnapshot, 'dom' | 'screenshot'> & {
  domRef: string;
  screenshotRef: string;
};

export type StoredPageAudit =
  | { ok: true; snapshot: StoredSnapshot; runs: DetectorRun[]; aggregation: PageAggregation }
  | { ok: false; requestedUrl: string; error: CollectError };

export interface FinalVerdict {
  status: FinalStatus;
  /** Date ISO 8601 de la dernière décision. */
  at: string;
}

export interface StoredPage {
  id: string;
  planned: PlannedPage;
  audit: StoredPageAudit;
  /** Statuts finaux décidés, par critère ; un critère non décidé est absent. */
  finalStatuses: Partial<Record<CriterionId, FinalVerdict>>;
}

export interface StoredAudit {
  id: string;
  name: string | null;
  auditor: string | null;
  createdAt: string;
  status: AuditStatus;
  /** Date ISO 8601 de la dernière fin d'audit (spec 5.5, §4.2) ; `null` hors de l'état `done`. */
  finishedAt: string | null;
  engine: { name: string; version: string };
  rgaaVersion: string;
  ai: ReportAi | null;
  plan: AuditPlan;
  /** L'IA est-elle permise pour cet audit (case « Ne pas utiliser l'IA » décochée) ? */
  useAi: boolean;
  /** Pages auditées ; vide pour un brouillon ou un audit interrompu. */
  pages: StoredPage[];
  /** Verdicts de l'échantillon, recalculés à la lecture. */
  aggregation: SampleAggregation;
  warnings: string[];
}

export interface DecisionInput {
  auditId: string;
  pageId: string;
  criterion: CriterionId;
  /** `null` : revenir à « non décidé ». */
  to: FinalStatus | null;
  reason?: string;
  author?: string;
}

/**
 * Origine d'une décision (spec 5.3, §4.3) : `manual` statut choisi par l'auditeur ; `proposal` statut
 * repris de la proposition de l'outil et enregistré tel quel.
 */
export type DecisionOrigin = 'manual' | 'proposal';

export interface DecisionRecord {
  auditId: string;
  pageId: string;
  criterion: CriterionId;
  /** Date ISO 8601. */
  at: string;
  from: FinalStatus | null;
  to: FinalStatus | null;
  reason: string | null;
  author: string | null;
  origin: DecisionOrigin;
}

// --- Saisie de l'auditeur (spec 5.3) ---

/** Impact d'une non-conformité pour l'utilisateur (spec 5.3, §4.2). */
export type UserImpact = 'mineur' | 'majeur' | 'bloquant';

export const USER_IMPACTS: readonly UserImpact[] = ['mineur', 'majeur', 'bloquant'];

/** Limites de la saisie (spec 5.3, §4). */
export const REVIEW_LIMITS = {
  comment: 5000,
  description: 2000,
  recommendation: 2000,
  nonConformities: 50,
} as const;

/** Une non-conformité relevée par l'auditeur sur une page et un critère. */
export interface NonConformity {
  description: string;
  /** Correction à apporter. */
  recommendation: string | null;
  impact: UserImpact | null;
  /** Facile à corriger. */
  quickWin: boolean;
  /** `detector/ruleId` quand elle vient de la reprise d'un constat. */
  source: string | null;
}

/** Constats d'un critère comptés par niveau. */
export interface FindingCounts {
  certain: number;
  review: number;
  ai: number;
}

/** Une ligne de la grille d'une page (spec 5.3, §5.1). */
export interface PageReviewRow {
  criterion: CriterionId;
  proposedStatus: ProposedStatus;
  finalStatus: FinalStatus | null;
  findings: FindingCounts;
  nonConformityCount: number;
  hasComment: boolean;
  /** Images de l'auditeur jointes au critère (spec 5.4, §6.4). */
  attachmentCount: number;
}

/** Page auditée vue par la grille. */
export interface ReviewedPage {
  id: string;
  planned: PlannedPage;
  finalUrl: string;
  title: string | null;
  /** DOM rendu et capture pleine page dans l'entrepôt de l'audit (spec 5.4, §4.2). */
  domRef: string;
  screenshotRef: string;
}

/** Grille d'une page : 106 critères dans l'ordre du référentiel. */
export interface PageReview {
  auditId: string;
  auditName: string | null;
  /** Date ISO 8601 de création (titre par défaut d'un audit sans nom). */
  auditCreatedAt: string;
  auditStatus: AuditStatus;
  page: ReviewedPage;
  criteria: PageReviewRow[];
  decidedCount: number;
  /** Constats sans critère du référentiel (critère `?` ou hors référentiel ; spec 5.4, §5). */
  unmappedCount: number;
}

/** Tout ce qu'il faut pour l'écran d'un critère (spec 5.3, §5.1). */
export interface CriterionReview {
  auditId: string;
  auditName: string | null;
  auditCreatedAt: string;
  auditStatus: AuditStatus;
  page: ReviewedPage;
  /** Verdict du moteur, constats et preuves compris. */
  verdict: CriterionVerdict;
  finalStatus: FinalStatus | null;
  comment: string | null;
  nonConformities: NonConformity[];
  /** Augmente à chaque enregistrement ; 0 avant le premier. */
  revision: number;
  updatedAt: string | null;
  /** Journal du critère, dans l'ordre d'écriture. */
  decisions: DecisionRecord[];
  /** Images de l'auditeur, dans l'ordre d'ajout (spec 5.4, §6). */
  attachments: Attachment[];
}

/** Constats hors grille d'une page (spec 5.4, §5). */
export interface UnmappedReview {
  auditId: string;
  auditName: string | null;
  auditCreatedAt: string;
  auditStatus: AuditStatus;
  page: ReviewedPage;
  /** Dans l'ordre des exécutions, puis des constats. */
  findings: Finding[];
}

// --- Images de l'auditeur (spec 5.4, §6) ---

export type AttachmentMediaType = 'image/png' | 'image/jpeg' | 'image/webp';

export const ATTACHMENT_MEDIA_TYPES: readonly AttachmentMediaType[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
];

/** Limites des images (spec 5.4, §6.1). */
export const ATTACHMENT_LIMITS = {
  /** Octets par image : 5 Mio. */
  bytes: 5 * 1024 * 1024,
  caption: 300,
  perCriterion: 10,
} as const;

/** Image jointe par l'auditeur à un critère d'une page. */
export interface Attachment {
  id: number;
  pageId: string;
  criterion: CriterionId;
  /** Nom du fichier dans le dossier des images de l'audit : `<uuid>.<png|jpg|webp>`. */
  file: string;
  mediaType: AttachmentMediaType;
  size: number;
  caption: string;
  /** Date ISO 8601. */
  createdAt: string;
}

export interface AttachmentInput {
  auditId: string;
  pageId: string;
  criterion: CriterionId;
  file: string;
  mediaType: AttachmentMediaType;
  size: number;
  caption: string;
}

// --- Rapport de l'auditeur (spec 5.5, §4.3) ---

/** Décision de l'auditeur sur un critère d'une page : ni proposition ni constat de l'outil. */
export interface AuditReportCriterion {
  criterion: CriterionId;
  /** `null` : non testé. */
  finalStatus: FinalStatus | null;
  comment: string | null;
  nonConformities: NonConformity[];
  /** Images de l'auditeur, dans l'ordre d'ajout. */
  attachments: Attachment[];
}

interface ReportPageBase {
  id: string;
  planned: PlannedPage;
}

export type AuditReportPage =
  | (ReportPageBase & {
      audited: true;
      finalUrl: string;
      title: string | null;
      /** 106 critères dans l'ordre du référentiel. */
      criteria: AuditReportCriterion[];
    })
  | (ReportPageBase & { audited: false; error: CollectError });

/** Tout ce qu'il faut au rapport d'audit : décisions de l'auditeur seulement. */
export interface AuditReport {
  id: string;
  name: string | null;
  auditor: string | null;
  createdAt: string;
  finishedAt: string | null;
  status: AuditStatus;
  rgaaVersion: string;
  engine: { name: string; version: string };
  /** Pages dans l'ordre du plan ; vide tant que l'audit n'a pas de résultats. */
  pages: AuditReportPage[];
}

/** Enregistrement de la saisie de la déclaration (spec 5.6, §6). */
export interface StatementInput {
  auditId: string;
  /** Révision lue avant la saisie ; 0 : rien d'enregistré. */
  revision: number;
  fields: StatementFields;
}

export interface StoredStatement extends StatementInput {
  updatedAt: string;
}

/** Enregistrement de la saisie d'un critère (spec 5.3, §5.2). */
export interface ReviewInput {
  auditId: string;
  pageId: string;
  criterion: CriterionId;
  /** Révision lue avant la saisie. */
  revision: number;
  /** `null` : non testé. */
  status: FinalStatus | null;
  origin: DecisionOrigin;
  /** Motif du changement de statut (journal). */
  reason?: string;
  comment: string | null;
  /** Liste complète : remplace les non-conformités enregistrées. */
  nonConformities: NonConformity[];
}

export interface ReviewSaved {
  revision: number;
  /** Décision écrite ; `null` si le statut n'a pas changé. */
  decision: DecisionRecord | null;
}

/** Brouillon créé dans l'application (spec 5.2, §4.2). */
export interface DraftInput {
  id: string;
  name: string;
  auditor?: string;
  /** Validé par `parseAuditPlan`. */
  plan: AuditPlan;
  useAi: boolean;
  /** Moteur et référentiel de l'application qui crée le brouillon. */
  info: Pick<ReportInfo, 'engine' | 'referential'>;
}

export type DraftUpdate = Pick<DraftInput, 'name' | 'auditor' | 'plan' | 'useAi'>;

export type RunOutcome = 'running' | 'succeeded' | 'failed' | 'cancelled';

/** Un lancement du moteur sur un audit (table `audit_run`). */
export interface AuditRun {
  auditId: string;
  /** 1 pour le premier lancement, puis 2… */
  number: number;
  startedAt: string;
  finishedAt: string | null;
  pid: number | null;
  heartbeatAt: string;
  /** Page en cours (à partir de 1) ; 0 avant la première page. */
  position: number;
  total: number;
  url: string | null;
  outcome: RunOutcome;
  message: string | null;
}

export interface RunProgress {
  position: number;
  total: number;
  url: string;
}

export interface CompleteRunInput {
  audit: SampleAudit;
  info: ReportInfo;
  artifacts: ArtifactStore;
}

/** Port de persistance des audits (architecture, §8). */
export interface AuditRepository {
  /** Écrit DOM et captures dans l'entrepôt, puis l'audit en base dans une transaction. */
  saveAudit(input: SavedAuditInput): Promise<StoredAuditSummary>;
  /** Audit reconstitué ; `null` s'il est inconnu. */
  getAudit(auditId: string): StoredAudit | null;
  /** Du plus récent au plus ancien. */
  listAudits(): StoredAuditSummary[];
  recordDecision(decision: DecisionInput): DecisionRecord;
  /** Journal dans l'ordre d'écriture, filtré par page et critère s'ils sont donnés. */
  listDecisions(auditId: string, pageId?: string, criterion?: CriterionId): DecisionRecord[];
  /** Brouillon (spec 5.2, §4.2) ; identifiant pris : `AuditExistsError`. */
  createDraft(input: DraftInput): StoredAuditSummary;
  /** Hors brouillon : `AuditStateError` ; inconnu : `UnknownAuditError`. */
  updateDraft(auditId: string, update: DraftUpdate): StoredAuditSummary;
  deleteDraft(auditId: string): void;
  /** Brouillon ou interrompu → `running` ; autre audit en cours : `RunInProgressError`. */
  startRun(auditId: string, options: { pid: number | null }): AuditRun;
  /** Avancement et battement de cœur du lancement en cours ; hors `running` : `AuditStateError`. */
  heartbeat(auditId: string, progress?: RunProgress): void;
  /** Écrit les résultats (comme `saveAudit`), `running` → `review`. */
  completeRun(auditId: string, input: CompleteRunInput): Promise<StoredAuditSummary>;
  /** `running` → `interrupted`, lancement `failed` (ou `cancelled`). */
  failRun(auditId: string, failure: { message: string; cancelled?: boolean }): void;
  /** Dernier lancement ; `null` s'il n'y en a pas. */
  getRun(auditId: string): AuditRun | null;
  /** Lancements sans battement depuis `RUN_STALE_AFTER_MS` → `interrupted` ; rend les audits concernés. */
  expireStaleRuns(): string[];
  /** Grille d'une page (spec 5.3, §5.1) ; audit inconnu : `null` ; page sans verdict : `UnknownVerdictError`. */
  getPageReview(auditId: string, pageId: string): PageReview | null;
  /** Écran d'un critère ; audit inconnu : `null` ; verdict absent : `UnknownVerdictError`. */
  getCriterionReview(
    auditId: string,
    pageId: string,
    criterion: CriterionId,
  ): CriterionReview | null;
  /**
   * Saisie d'un critère dans une transaction (spec 5.3, §5.2) : audit hors `review` →
   * `AuditStateError` ; révision dépassée → `ReviewConflictError` ; limites → `ReviewLimitError`.
   */
  saveReview(input: ReviewInput): ReviewSaved;
  /** Constats hors grille d'une page (spec 5.4, §5) ; audit inconnu : `null` ; page sans verdict : `UnknownVerdictError`. */
  getUnmappedReview(auditId: string, pageId: string): UnmappedReview | null;
  /** La clé est-elle une preuve citée dans la base pour cet audit (spec 5.4, §4.3) ? */
  isAuditArtifact(auditId: string, key: string): boolean;
  /** Images d'un critère, dans l'ordre d'ajout ; verdict absent : `UnknownVerdictError`. */
  listAttachments(auditId: string, pageId: string, criterion: CriterionId): Attachment[];
  /**
   * Joint une image (spec 5.4, §6.7), dans une transaction : audit inconnu → `UnknownAuditError` ;
   * hors `review` → `AuditStateError` ; verdict absent → `UnknownVerdictError` ; légende vide ou trop
   * longue → `ReviewLimitError` ; déjà 10 images → `AttachmentLimitError`.
   */
  addAttachment(input: AttachmentInput): Attachment;
  /** Image de cet audit ; `null` sinon. */
  getAttachment(auditId: string, attachmentId: number): Attachment | null;
  /** Supprime la ligne et la rend (fichier à effacer) ; `UnknownAttachmentError`, `AuditStateError`. */
  deleteAttachment(auditId: string, attachmentId: number): Attachment;
  /**
   * Fin d'audit (spec 5.5, §4.3), dans une transaction : audit inconnu → `UnknownAuditError` ; hors
   * `review` → `AuditStateError` ; aucune page auditée ou critère non testé → `AuditIncompleteError` ;
   * sinon état `done`, date de fin.
   */
  finishAudit(auditId: string): StoredAuditSummary;
  /** Reprise de la relecture : hors `done` → `AuditStateError` ; état `review`, date de fin effacée. */
  reopenAudit(auditId: string): StoredAuditSummary;
  /** Rapport de l'auditeur (spec 5.5, §4.3) ; audit inconnu : `null`. */
  getAuditReport(auditId: string): AuditReport | null;
  /** Saisie de la déclaration d'accessibilité (spec 5.6, §6) ; `null` si rien n'est enregistré. */
  getStatement(auditId: string): StoredStatement | null;
  /**
   * Audit terminé, sinon `AuditStateError` ; valeur fausse : `ReviewLimitError` ; révision dépassée :
   * `StatementConflictError`. `revision` : 0 au premier enregistrement.
   */
  saveStatement(input: StatementInput): StoredStatement;
  /** Dernière saisie enregistrée pour la même adresse de site, normalisée. */
  findStatementForSite(siteUrl: string): StoredStatement | null;
  close(): void;
}

export interface SqliteRepositoryOptions {
  /** Horloge (tests). Défaut : `new Date()`. */
  now?: () => Date;
}

/** Fichier illisible par SQLite (pas une base, droits…). */
export class StoreOpenError extends Error {
  constructor(file: string, cause: unknown) {
    super(
      `Base d'audits illisible : ${file} : ${cause instanceof Error ? cause.message : String(cause)}`,
      { cause },
    );
    this.name = 'StoreOpenError';
  }
}

/** Base créée par une version plus récente de l'outil. */
export class StoreVersionError extends Error {
  readonly version: number;

  constructor(file: string, version: number, supported: number) {
    super(
      `Base d'audits de version ${version}, plus récente que celle de l'outil (${supported}) : ${file}`,
    );
    this.name = 'StoreVersionError';
    this.version = version;
  }
}

/** Donnée relue invalide : la base a été modifiée hors de l'outil. */
export class StoreCorruptError extends Error {
  constructor(message: string) {
    super(`Base d'audits corrompue : ${message}`);
    this.name = 'StoreCorruptError';
  }
}

/** Audit absent de la base. */
export class UnknownAuditError extends Error {
  constructor(auditId: string) {
    super(`Audit inconnu : ${auditId}`);
    this.name = 'UnknownAuditError';
  }
}

/** Opération impossible dans l'état actuel de l'audit. */
export class AuditStateError extends Error {
  readonly status: AuditStatus;

  constructor(auditId: string, status: AuditStatus, action: string) {
    super(`Impossible de ${action} l'audit ${auditId} : état ${status}.`);
    this.name = 'AuditStateError';
    this.status = status;
  }
}

/** Un autre audit est déjà en cours (un seul à la fois, spec 5.2, §4). */
export class RunInProgressError extends Error {
  readonly runningAuditId: string;

  constructor(runningAuditId: string) {
    super(`Un audit est déjà en cours : ${runningAuditId}`);
    this.name = 'RunInProgressError';
    this.runningAuditId = runningAuditId;
  }
}

export class AuditExistsError extends Error {
  constructor(id: string) {
    super(`Audit déjà enregistré : ${id}`);
    this.name = 'AuditExistsError';
  }
}

/** Audit, page ou critère sans verdict (page non auditable, critère `?` ou hors référentiel). */
export class UnknownVerdictError extends Error {
  constructor(auditId: string, pageId: string, criterion: string) {
    super(`Verdict inconnu : audit ${auditId}, ${pageId}, critère ${criterion}.`);
    this.name = 'UnknownVerdictError';
  }
}

/** Décision qui ne change pas le statut final. */
export class NoopDecisionError extends Error {
  constructor(status: FinalStatus | null) {
    super(`Décision sans effet : le statut final est déjà ${status ?? 'non décidé'}.`);
    this.name = 'NoopDecisionError';
  }
}

/** Saisie faite sur une révision dépassée : le critère a été enregistré entre-temps (spec 5.3, §5.2). */
export class ReviewConflictError extends Error {
  readonly currentRevision: number;

  constructor(currentRevision: number) {
    super(`Ce critère a été modifié entre-temps (révision ${currentRevision}).`);
    this.name = 'ReviewConflictError';
    this.currentRevision = currentRevision;
  }
}

/** Déclaration enregistrée entre-temps (spec 5.6, §10.2). */
export class StatementConflictError extends Error {
  readonly currentRevision: number;

  constructor(currentRevision: number) {
    super(`Cette déclaration a été modifiée entre-temps (révision ${currentRevision}).`);
    this.name = 'StatementConflictError';
    this.currentRevision = currentRevision;
  }
}

/** Saisie au-delà des limites (spec 5.3, §4) : le service les vérifie avant, le dépôt les garantit. */
export class ReviewLimitError extends Error {
  constructor(message: string) {
    super(`Saisie refusée : ${message}`);
    this.name = 'ReviewLimitError';
  }
}

/** Déjà 10 images pour ce critère de cette page (spec 5.4, §6.1). */
export class AttachmentLimitError extends Error {
  constructor(limit: number) {
    super(`Image refusée : ${limit} images au plus par critère.`);
    this.name = 'AttachmentLimitError';
  }
}

/**
 * Fin d'audit impossible (spec 5.5, §4.1) : critères non testés sur des pages auditées, ou aucune page
 * auditée (`pages` vide).
 */
export class AuditIncompleteError extends Error {
  /** Critères non testés, toutes pages confondues. */
  readonly notTested: number;
  /** Pages auditées, dans l'ordre du plan, avec leurs critères non testés (zéro compris). */
  readonly pages: { id: string; notTested: number }[];

  constructor(auditId: string, pages: { id: string; notTested: number }[]) {
    const notTested = pages.reduce((sum, page) => sum + page.notTested, 0);
    super(
      pages.length === 0
        ? `Impossible de terminer l'audit ${auditId} : aucune page auditée.`
        : `Impossible de terminer l'audit ${auditId} : ${notTested} ${notTested === 1 ? 'critère non testé' : 'critères non testés'}.`,
    );
    this.name = 'AuditIncompleteError';
    this.notTested = notTested;
    this.pages = pages;
  }
}

/** Image inconnue, ou d'un autre audit. */
export class UnknownAttachmentError extends Error {
  constructor(auditId: string, attachmentId: number) {
    super(`Image inconnue : audit ${auditId}, image ${attachmentId}.`);
    this.name = 'UnknownAttachmentError';
  }
}
