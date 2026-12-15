import { AuditIncompleteError, AuditStateError, UnknownAuditError } from '@a11y-auditor/core/store';
import type { ServiceContext } from '../context.ts';
import { AuditNotFoundError } from './audits.ts';
import { AuditActionError } from './drafts.ts';
import { NOTHING_TO_FINISH, remainingLabel } from './rate.ts';

// Fin d'audit et reprise de la relecture (spec 5.5, §4 et §6).

/** Traduit les erreurs du dépôt : audit inconnu, état qui ne permet pas l'action, audit incomplet. */
export function guardedState<T>(auditId: string, stateMessage: string, work: () => T): T {
  try {
    return work();
  } catch (error) {
    if (error instanceof UnknownAuditError) throw new AuditNotFoundError(auditId);
    if (error instanceof AuditStateError) throw new AuditActionError(stateMessage);
    if (error instanceof AuditIncompleteError) {
      throw new AuditActionError(
        error.pages.length === 0 ? NOTHING_TO_FINISH : remainingLabel(error.notTested),
      );
    }
    throw error;
  }
}

/**
 * « Terminer l'audit » : audit inconnu → `AuditNotFoundError` ; refus → `AuditActionError` (« Il reste
 * 37 critères à décider. », « Aucune page auditée : rien à terminer. », « Cet audit n’est pas à relire. »).
 */
export function finishAudit(ctx: ServiceContext, auditId: string): void {
  guardedState(auditId, 'Cet audit n’est pas à relire.', () => ctx.repository.finishAudit(auditId));
}

/** « Reprendre la relecture » : refus → `AuditActionError` (« Cet audit n’est pas terminé. »). */
export function reopenAudit(ctx: ServiceContext, auditId: string): void {
  guardedState(auditId, 'Cet audit n’est pas terminé.', () => ctx.repository.reopenAudit(auditId));
}
