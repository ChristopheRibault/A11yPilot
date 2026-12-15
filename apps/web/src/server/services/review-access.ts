import type { ReviewedPage } from '@a11y-auditor/core/store';
import { UnknownVerdictError } from '@a11y-auditor/core/store';
import type { ServiceContext } from '../context.ts';
import { AuditNotFoundError } from './audits.ts';

// Accès communs aux écrans d'une page relue (spec 5.3 et 5.4) : erreurs 404, en-tête de page.

/** Page inconnue, non auditable, ou critère inconnu : écran introuvable (404). */
export class ReviewNotFoundError extends Error {
  constructor(auditId: string, pageId: string, criterion?: string) {
    super(
      `Saisie introuvable : audit ${auditId}, ${pageId}${criterion === undefined ? '' : `, critère ${criterion}`}.`,
    );
    this.name = 'ReviewNotFoundError';
  }
}

/** Page vue par les écrans : libellé, sinon titre, sinon adresse demandée. */
export function pageView(page: ReviewedPage): { id: string; title: string; url: string } {
  return {
    id: page.id,
    title: page.planned.label ?? page.title ?? page.planned.url,
    url: page.planned.url,
  };
}

/** Rang de la page dans le plan de l'audit (à partir de 0), pour `pageHeading`. */
export function pageIndex(ctx: ServiceContext, auditId: string, pageId: string): number {
  const pages = ctx.repository.getAuditReport(auditId)?.pages ?? [];
  return pages.findIndex((page) => page.id === pageId);
}

/** Lecture du dépôt : audit inconnu → `AuditNotFoundError` ; verdict absent → `ReviewNotFoundError`. */
export function guarded<T>(
  auditId: string,
  pageId: string,
  criterion: string | undefined,
  read: () => T | null,
): T {
  let value: T | null;
  try {
    value = read();
  } catch (error) {
    if (error instanceof UnknownVerdictError) {
      throw new ReviewNotFoundError(auditId, pageId, criterion);
    }
    throw error;
  }
  if (value === null) throw new AuditNotFoundError(auditId);
  return value;
}
