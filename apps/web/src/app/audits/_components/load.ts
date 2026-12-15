import { notFound } from 'next/navigation';
import { StoreCorruptError } from '@a11y-auditor/core/store';
import { getDataState, type DataState, type ServiceContext } from '../../../server/context.ts';
import { AuditNotFoundError, ReviewNotFoundError } from '../../../server/services/index.ts';

/** Écran à afficher à la place de l'audit : base absente, non configurée ou illisible. */
export type Unavailable = Exclude<DataState, { kind: 'ready' }>;

/** Titres des écrans « introuvable » (spec UI.9, §3.2), aussi titres du document. */
export const AUDIT_NOT_FOUND = 'Audit introuvable';
export const REVIEW_NOT_FOUND = 'Page ou critère introuvable';

type Loaded<T> =
  | { kind: 'value'; value: T }
  | { kind: 'unavailable'; state: Unavailable }
  | { kind: 'missing'; title: string };

function read<T>(reader: (ctx: ServiceContext) => T): Loaded<T> {
  const state = getDataState();
  if (state.kind !== 'ready') return { kind: 'unavailable', state };
  try {
    return { kind: 'value', value: reader(state.context) };
  } catch (error) {
    if (error instanceof AuditNotFoundError) return { kind: 'missing', title: AUDIT_NOT_FOUND };
    if (error instanceof ReviewNotFoundError) return { kind: 'missing', title: REVIEW_NOT_FOUND };
    // Base modifiée hors de l'outil : le message est affiché (Next masque celui des erreurs).
    if (error instanceof StoreCorruptError) {
      return {
        kind: 'unavailable',
        state: { kind: 'error', cause: 'corrupt', message: error.message },
      };
    }
    throw error;
  }
}

/**
 * Lecture d'un audit par un service : base pas prête ou illisible → écran d'explication
 * (`{ unavailable }`) ; audit, page ou critère inconnu → 404.
 */
export function loadAudit<T>(
  reader: (ctx: ServiceContext) => T,
): { value: T; unavailable?: never } | { unavailable: Unavailable } {
  const loaded = read(reader);
  if (loaded.kind === 'missing') notFound();
  return loaded.kind === 'value' ? { value: loaded.value } : { unavailable: loaded.state };
}

/**
 * Titre du document (`generateMetadata`) : `fallback` sans base utilisable ; inconnu → titre de
 * l'écran 404, que `notFound()` levé ici perdrait (spec UI.9, §5).
 */
export function loadTitle(reader: (ctx: ServiceContext) => string, fallback: string): string {
  const loaded = read(reader);
  if (loaded.kind === 'missing') return loaded.title;
  return loaded.kind === 'value' ? loaded.value : fallback;
}
