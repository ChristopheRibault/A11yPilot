import {
  PROPOSED_STATUSES,
  PROPOSED_STATUS_LABELS,
  pageIdOf,
  type AuditStatus,
  type PlannedPage,
  type StoredAudit,
  type PageType,
  type ProposedStatus,
  type StoredAuditSummary,
  type StoredPage,
} from '@a11y-auditor/core/store';
import type { ServiceContext } from '../context.ts';
import {
  aiLabel,
  auditTitle,
  formatDateTime,
  NBSP,
  pageHeading,
  pagesLabel,
  progressLabel,
  shortProgressLabel,
} from './format.ts';
import {
  CONFORMITY_LEVEL_LABELS,
  NOTHING_TO_FINISH,
  rateLabelOf,
  rateSummary,
  remainingLabel,
  reportRate,
  type RateSummary,
} from './rate.ts';
import { reviewPaths } from './review-paths.ts';

/** Audit inconnu de la base. */
export class AuditNotFoundError extends Error {
  constructor(auditId: string) {
    super(`Audit introuvable : ${auditId}`);
    this.name = 'AuditNotFoundError';
  }
}

export interface Progress {
  decided: number;
  total: number;
  /** « 2 critères décidés sur 212 » ; dans la liste : « 2 / 212 critères » (spec UI.1, §5.1). */
  label: string;
}

export interface AuditListItem {
  id: string;
  /** Nom de l'audit, sinon « Audit du 10 décembre 2026 ». */
  title: string;
  href: string;
  /** « 10 décembre 2026 à 13:00 ». */
  dateLabel: string;
  status: AuditStatus;
  /** Auditeur, s'il est connu. */
  auditor: string | null;
  /** « 3 pages, 1 non auditable », « 2 pages » ; sans résultats : « 2 pages prévues ». */
  pagesLabel: string;
  progress: Progress;
  /** « Brouillon », « En cours »… */
  statusLabel: string;
  /** Taux d'un audit terminé : « 86,7 % », « Sans objet » ; sinon « — » (spec 5.5, §5.3). */
  rateLabel: string;
  /** Niveau d'un audit terminé et complet (« Conformité partielle »…) ; `null` sinon. */
  levelLabel: string | null;
}

export interface StatusCount {
  status: ProposedStatus;
  label: string;
  count: number;
}

interface OverviewPageBase {
  id: string;
  /** Libellé, sinon titre du document, sinon adresse. */
  title: string;
  /** Adresse demandée, affichée en texte. */
  url: string;
  typeLabel: string | null;
  /** Ensemble de pages, s'il a été donné dans le plan. */
  group: string | null;
  /** Titre de la carte (spec UI.4, §5.1) : « Page 1 · Accueil », « Page 3 » si le titre est l'adresse. */
  heading: string;
}

export type OverviewPage =
  | (OverviewPageBase & {
      auditable: true;
      proposals: StatusCount[];
      /** Critères décidés de la page, libellé « 2 critères décidés sur 106 » (spec 5.3, §6.1). */
      progress: Progress;
      /** Grille de saisie de la page. */
      reviewHref: string;
    })
  | (OverviewPageBase & { auditable: false; failure: string });

/** Page prévue (brouillon, audit en cours ou interrompu) : pas encore de résultat. */
export interface PlannedPageView {
  /** `page-1`… */
  id: string;
  /** Libellé, sinon adresse. */
  title: string;
  /** « Page 1 · Accueil », « Page 2 » sans libellé (spec UI.4, §5.1). */
  heading: string;
  url: string;
  typeLabel: string | null;
}

/** Dernier lancement, tel qu'affiché. */
export interface RunView {
  /** « 10 décembre 2026 à 13:00 ». */
  startedLabel: string;
  /** Message d'échec ou d'arrêt ; `null` sinon. */
  message: string | null;
}

/** Actions proposées selon l'état (spec 5.2, §6.2). */
export interface AuditActions {
  launch: boolean;
  /** « Relancer » plutôt que « Lancer » (audit interrompu). */
  relaunch: boolean;
  edit: boolean;
  delete: boolean;
  cancel: boolean;
}

/** Section « Fin d'audit » de la vue d'ensemble (spec 5.5, §5.1). */
export interface AuditFinishView {
  /**
   * « Il reste 37 critères à décider sur 318. », « Tous les critères sont décidés. », « Aucune page
   * auditée : rien à terminer. » ; `null` pour un audit terminé et complet.
   */
  remainingLabel: string | null;
  /** Bouton « Terminer l'audit » : à relire et tout décidé. */
  canFinish: boolean;
  /** Bouton « Reprendre la relecture » : audit terminé. */
  canReopen: boolean;
  finishHref: string;
  reopenHref: string;
  reportHref: string;
  /** Lien vers le rapport : audit terminé, ou au moins un critère décidé (spec UI.4, §5.1). */
  showReport: boolean;
  /** « Terminé le 14 décembre 2026 à 18:00 » (« Terminé » sans date connue) ; `null` hors de l'état terminé. */
  finishedLabel: string | null;
  /** Audit terminé et complet seulement. */
  rate: RateSummary | null;
}

export interface AuditOverview {
  id: string;
  title: string;
  status: AuditStatus;
  /** « Brouillon », « En cours », « Interrompu », « À relire », « Terminé ». */
  statusLabel: string;
  auditor: string | null;
  /** Pages prévues, tant que l'audit n'a pas de résultats ; vide ensuite. */
  plannedPages: PlannedPageView[];
  run: RunView | null;
  actions: AuditActions;
  dateLabel: string;
  /** Ligne sous le titre : « 10 décembre 2026 à 13:00 · Camille · RGAA 4.1.2 » (spec UI.4, §5.1). */
  metaLine: string;
  /** Encadré d'un audit interrompu, motif compris ; `null` dans les autres états. */
  interruption: string | null;
  rgaaVersion: string;
  /** « @a11y-auditor/core 0.0.0 ». */
  engineLabel: string;
  /** « fake mini, 0,0123 $ dépensés sur 1 $ » ou « Non utilisée ». */
  aiLabel: string;
  warnings: string[];
  progress: Progress;
  /** Propositions de l'outil pour l'échantillon, une ligne par statut. */
  proposals: StatusCount[];
  pages: OverviewPage[];
  /** `null` tant que l'audit n'a pas de résultats. */
  finish: AuditFinishView | null;
}

export const PAGE_TYPE_LABELS: Readonly<Record<PageType, string>> = {
  accueil: 'Accueil',
  contact: 'Contact',
  'mentions-legales': 'Mentions légales',
  accessibilite: 'Accessibilité',
  'plan-du-site': 'Plan du site',
  aide: 'Aide',
  authentification: 'Authentification',
  autre: 'Autre',
};

/** Libellés des états d'un audit (spec 5.2, §4). */
export const AUDIT_STATUS_LABELS: Readonly<Record<AuditStatus, string>> = {
  draft: 'Brouillon',
  running: 'En cours',
  interrupted: 'Interrompu',
  review: 'À relire',
  done: 'Terminé',
};

/** L'audit a-t-il des résultats enregistrés ? Avant : pages prévues seulement. */
const hasResults = (status: AuditStatus): boolean => status === 'review' || status === 'done';

/** Progression d'un audit sans résultats. */
const NO_PROGRESS: Progress = { decided: 0, total: 0, label: '—' };

const progress = (decided: number, total: number): Progress => ({
  decided,
  total,
  label: progressLabel(decided, total),
});

/** Les cinq statuts dans l'ordre d'affichage, zéros compris. */
function countByStatus(statuses: readonly ProposedStatus[]): StatusCount[] {
  return PROPOSED_STATUSES.map((status) => ({
    status,
    label: PROPOSED_STATUS_LABELS[status].one,
    count: statuses.filter((s) => s === status).length,
  }));
}

function listItem(ctx: ServiceContext, summary: StoredAuditSummary): AuditListItem {
  const { timeZone } = ctx;
  return {
    id: summary.id,
    title: auditTitle(summary.name, summary.createdAt, timeZone),
    href: `/audits/${summary.id}`,
    dateLabel: formatDateTime(summary.createdAt, timeZone),
    status: summary.status,
    auditor: summary.auditor,
    ...(hasResults(summary.status)
      ? {
          pagesLabel: pagesLabel(summary.pageCount, summary.failedPages),
          progress: {
            decided: summary.decidedCount,
            total: summary.verdictCount,
            label: shortProgressLabel(summary.decidedCount, summary.verdictCount),
          },
        }
      : { pagesLabel: plannedPagesLabel(summary.pageCount), progress: NO_PROGRESS }),
    statusLabel: AUDIT_STATUS_LABELS[summary.status],
    ...listRate(ctx, summary),
  };
}

/** Taux et niveau d'un audit terminé (spec 5.5, §5.3 ; UI.1, §5.1) ; « — » pour tout autre état. */
function listRate(
  ctx: ServiceContext,
  summary: StoredAuditSummary,
): Pick<AuditListItem, 'rateLabel' | 'levelLabel'> {
  const none = { rateLabel: '—', levelLabel: null };
  if (summary.status !== 'done') return none;
  const report = ctx.repository.getAuditReport(summary.id);
  if (report === null) return none;
  const rate = reportRate(report, criterionIds(ctx));
  return {
    rateLabel: rateLabelOf(rate),
    levelLabel:
      rate.kind === 'complete' && rate.level !== null ? CONFORMITY_LEVEL_LABELS[rate.level] : null,
  };
}

/** Ordre des états dans la phrase de résumé, et leurs accords (spec UI.1, §5.1). */
const SUMMARY_PARTS: readonly (readonly [AuditStatus, string, string])[] = [
  ['running', 'en cours', 'en cours'],
  ['interrupted', 'interrompu', 'interrompus'],
  ['review', 'à relire', 'à relire'],
  ['done', 'terminé', 'terminés'],
  ['draft', 'brouillon', 'brouillons'],
];

/** « 5 audits : 2 à relire, 1 terminé, 2 brouillons. » ; `null` pour une liste vide. */
export function auditListSummary(items: readonly Pick<AuditListItem, 'status'>[]): string | null {
  if (items.length === 0) return null;
  const parts = SUMMARY_PARTS.flatMap(([status, one, many]) => {
    const count = items.filter((item) => item.status === status).length;
    if (count === 0) return [];
    return [`${count} ${count > 1 ? many : one}`];
  });
  const audits = `${items.length} audit${items.length > 1 ? 's' : ''}`;
  return `${audits}\u00a0: ${parts.join(', ')}.`;
}

const criterionIds = (ctx: ServiceContext) => ctx.referential.criteria.map((c) => c.id);

/** Section « Fin d'audit » : audit à relire ou terminé seulement (spec 5.5, §5.1). */
function finishView(
  ctx: ServiceContext,
  audit: StoredAudit,
  { decided, total }: Pick<Progress, 'decided' | 'total'>,
): AuditFinishView | null {
  if (!hasResults(audit.status)) return null;
  const report = ctx.repository.getAuditReport(audit.id);
  if (report === null) return null;
  const rate = reportRate(report, criterionIds(ctx));
  const done = audit.status === 'done';
  let remaining: string | null = null;
  if (rate.kind === 'incomplete') {
    if (rate.pages.length === 0) remaining = NOTHING_TO_FINISH;
    else if (rate.notTested > 0) remaining = remainingLabel(rate.notTested, total);
  }
  if (remaining === null && !done) remaining = 'Tous les critères sont décidés.';
  let finishedLabel: string | null = null;
  if (done) {
    finishedLabel =
      audit.finishedAt === null
        ? 'Terminé'
        : `Terminé le ${formatDateTime(audit.finishedAt, ctx.timeZone)}`;
  }
  return {
    remainingLabel: remaining,
    canFinish: !done && rate.kind === 'complete',
    canReopen: done,
    finishHref: reviewPaths.finish(audit.id),
    reopenHref: reviewPaths.reopen(audit.id),
    reportHref: reviewPaths.report(audit.id),
    showReport: done || decided > 0,
    finishedLabel,
    rate: done && rate.kind === 'complete' ? rateSummary(rate, audit.rgaaVersion) : null,
  };
}

/** « 1 page prévue », « 2 pages prévues ». */
function plannedPagesLabel(count: number): string {
  const s = count > 1 ? 's' : '';
  return `${count} page${s} prévue${s}`;
}

const typeLabelOf = (planned: PlannedPage): string | null =>
  planned.type === undefined ? null : PAGE_TYPE_LABELS[planned.type];

function plannedPageView(planned: PlannedPage, index: number): PlannedPageView {
  return {
    id: pageIdOf(index),
    title: planned.label ?? planned.url,
    heading: pageHeading(index, planned.label ?? null, planned.url),
    url: planned.url,
    typeLabel: typeLabelOf(planned),
  };
}

function actionsOf(status: AuditStatus): AuditActions {
  return {
    launch: status === 'draft',
    relaunch: status === 'interrupted',
    edit: status === 'draft' || status === 'interrupted',
    delete: status === 'draft',
    cancel: status === 'running',
  };
}

function runView(ctx: ServiceContext, audit: StoredAudit): RunView | null {
  const run = ctx.repository.getRun(audit.id);
  if (run === null) return null;
  return { startedLabel: formatDateTime(run.startedAt, ctx.timeZone), message: run.message };
}

function overviewPage(auditId: string, page: StoredPage, index: number): OverviewPage {
  const { planned, audit } = page;
  const title = planned.label ?? (audit.ok ? audit.snapshot.title : null) ?? planned.url;
  const base: OverviewPageBase = {
    id: page.id,
    title,
    url: planned.url,
    typeLabel: typeLabelOf(planned),
    group: planned.group ?? null,
    heading: pageHeading(index, title, planned.url),
  };
  return audit.ok
    ? {
        ...base,
        auditable: true,
        proposals: countByStatus(audit.aggregation.verdicts.map((v) => v.proposedStatus)),
        progress: progress(
          Object.keys(page.finalStatuses).length,
          audit.aggregation.verdicts.length,
        ),
        reviewHref: reviewPaths.grid(auditId, page.id),
      }
    : { ...base, auditable: false, failure: audit.error.message };
}

/** Encadré d'un audit interrompu (spec UI.4, §5.2) ; point ajouté au motif qui n'en a pas. */
function interruptionOf(audit: StoredAudit, run: RunView | null): string | null {
  if (audit.status !== 'interrupted') return null;
  const message = run?.message?.trim() ?? '';
  if (message === '') return 'Audit interrompu. Il sera relancé depuis le début.';
  const reason = /[.!?]$/.test(message) ? message : `${message}.`;
  return `Audit interrompu${NBSP}: ${reason} Il sera relancé depuis le début.`;
}

/** « 10 décembre 2026 à 13:00 · Camille · RGAA 4.1.2 » ; auditeur omis s'il n'est pas connu. */
function metaLineOf(dateLabel: string, auditor: string | null, rgaaVersion: string): string {
  return [dateLabel, auditor, `RGAA ${rgaaVersion}`].filter((part) => part !== null).join(' · ');
}

/** Audits de la base, du plus récent au plus ancien ; un lancement sans nouvelles est d'abord clos. */
export function listAudits(ctx: ServiceContext): AuditListItem[] {
  ctx.repository.expireStaleRuns();
  return ctx.repository.listAudits().map((summary) => listItem(ctx, summary));
}

/** Audit inconnu : `AuditNotFoundError` ; ne lit que les résumés. */
export function assertAuditExists(ctx: ServiceContext, auditId: string): void {
  if (!ctx.repository.listAudits().some((audit) => audit.id === auditId)) {
    throw new AuditNotFoundError(auditId);
  }
}

/** Vue d'ensemble d'un audit ; `AuditNotFoundError` s'il est inconnu. */
export function getAuditOverview(ctx: ServiceContext, auditId: string): AuditOverview {
  ctx.repository.expireStaleRuns();
  const audit = ctx.repository.getAudit(auditId);
  if (audit === null) throw new AuditNotFoundError(auditId);
  let decided = 0;
  let total = 0;
  for (const page of audit.pages) {
    if (!page.audit.ok) continue;
    total += page.audit.aggregation.verdicts.length;
    decided += Object.keys(page.finalStatuses).length;
  }
  const run = runView(ctx, audit);
  const dateLabel = formatDateTime(audit.createdAt, ctx.timeZone);
  return {
    id: audit.id,
    title: auditTitle(audit.name, audit.createdAt, ctx.timeZone),
    status: audit.status,
    statusLabel: AUDIT_STATUS_LABELS[audit.status],
    auditor: audit.auditor,
    plannedPages: hasResults(audit.status)
      ? []
      : audit.plan.pages.map((planned, index) => plannedPageView(planned, index)),
    run,
    actions: actionsOf(audit.status),
    dateLabel,
    metaLine: metaLineOf(dateLabel, audit.auditor, audit.rgaaVersion),
    interruption: interruptionOf(audit, run),
    rgaaVersion: audit.rgaaVersion,
    engineLabel: `${audit.engine.name} ${audit.engine.version}`,
    aiLabel: aiLabel(audit.ai),
    warnings: audit.warnings,
    progress: progress(decided, total),
    proposals: countByStatus(audit.aggregation.verdicts.map((v) => v.proposedStatus)),
    pages: audit.pages.map((page, index) => overviewPage(audit.id, page, index)),
    finish: finishView(ctx, audit, { decided, total }),
  };
}
