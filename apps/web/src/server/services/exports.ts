import {
  gridFileOf,
  gridFrom,
  gridRefusalMessage,
  reportFileOf,
  type AuditReport,
  type GridOptions,
} from '@a11y-auditor/core/store';
import type { ServiceContext } from '../context.ts';
import { AuditNotFoundError } from './audits.ts';
import { quoted } from './format.ts';
import { reviewPaths } from './review-paths.ts';

// Exports d'un audit (spec 5.7, §6.1) : grille officielle et rapport HTML.

/** Section « Exports » de l'écran du rapport. */
export interface ExportScreen {
  /** Adresse de la grille (ODS) ; `null` si elle est impossible. */
  gridHref: string | null;
  /** Raison du refus de la grille ; `null` si elle est possible. */
  gridUnavailable: string | null;
  /** Adresse du rapport HTML. */
  reportHref: string;
  /** Audit non terminé : critères non décidés marqués « non testés » ; sinon `null`. */
  pendingNote: string | null;
}

export interface ExportFile {
  name: string;
  data: Uint8Array<ArrayBuffer>;
}

const PENDING_NOTE = `L’audit n’est pas terminé : les critères sans décision sont marqués ${quoted('non testés')} et aucun taux n’est calculé.`;

/** Audit inconnu ou sans résultats (brouillon, en cours, interrompu) : `AuditNotFoundError`. */
function reportOf(ctx: ServiceContext, auditId: string): AuditReport {
  const report = ctx.repository.getAuditReport(auditId);
  if (report === null || (report.status !== 'review' && report.status !== 'done')) {
    throw new AuditNotFoundError(auditId);
  }
  return report;
}

const gridOptions = (ctx: ServiceContext, auditId: string): GridOptions => ({
  siteName: ctx.repository.getStatement(auditId)?.fields.siteName ?? null,
  timeZone: ctx.timeZone,
});

/** Audit inconnu ou sans résultats : `AuditNotFoundError`. */
export function getExportScreen(ctx: ServiceContext, auditId: string): ExportScreen {
  const report = reportOf(ctx, auditId);
  const grid = gridFrom(report, ctx.referential, gridOptions(ctx, auditId));
  return {
    gridHref: grid.ok ? reviewPaths.downloadGrid(auditId) : null,
    gridUnavailable: grid.ok ? null : gridRefusalMessage(grid.reason, report.pages.length),
    reportHref: reviewPaths.downloadReport(auditId),
    pendingNote: report.status === 'done' ? null : PENDING_NOTE,
  };
}

/** Grille officielle remplie ; `null` si elle est impossible. Audit inconnu : `AuditNotFoundError`. */
export function getGridFile(ctx: ServiceContext, auditId: string): ExportFile | null {
  const file = gridFileOf(reportOf(ctx, auditId), ctx.referential, gridOptions(ctx, auditId));
  return file.ok ? { name: file.name, data: file.data } : null;
}

/** Rapport HTML autonome, images de l'auditeur incluses. Audit inconnu : `AuditNotFoundError`. */
export async function getReportFile(ctx: ServiceContext, auditId: string): Promise<ExportFile> {
  const file = await reportFileOf(reportOf(ctx, auditId), ctx.referential, {
    timeZone: ctx.timeZone,
    readImage: (name) => ctx.attachmentFiles.read(auditId, name),
  });
  // Audit sans résultats : déjà refusé par `reportOf`.
  if (!file.ok) throw new AuditNotFoundError(auditId);
  return { name: file.name, data: file.data };
}
