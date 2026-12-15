import { getFlash } from '../../../server/flash.ts';
import {
  emptyAuditForm,
  formRows,
  nonConformityRows,
  type AuditFormFields,
  type ReviewFormFields,
  type StatementFormFields,
} from '../../../server/services/index.ts';
import {
  IMAGE_OUTCOMES,
  IMAGE_PARAM,
  IMAGE_STATE_PARAM,
  type AuditFormState,
  type ImageFormState,
  type ReviewFormState,
  type StatementFormState,
} from '../_lib/form-posts.ts';

export interface FormSearchParams {
  saisie?: string | string[];
}

/** État du formulaire : saisies gardées par la dernière action (jeton `saisie`), sinon `initial`. */
export function formStateFrom(
  searchParams: FormSearchParams,
  initial: () => AuditFormFields = emptyAuditForm,
) {
  const kept = getFlash<AuditFormState>(searchParams.saisie);
  const fields = kept?.fields ?? initial();
  const errors = kept?.errors ?? [];
  const addPage = kept?.addPage === true;
  // Après une action sur les lignes (spec UI.2, §9.3) : lignes telles quelles, focus donné.
  if (kept?.rowFocus !== undefined) {
    return { fields, errors, rows: formRows(fields, { pad: false }), focusRow: kept.rowFocus };
  }
  const rows = formRows(fields, { addPage });
  // Ligne ajoutée (sans JavaScript) : la dernière, qui reçoit le focus (spec UI.2, §8).
  const focusRow = addPage && rows.length > formRows(fields).length ? rows.length - 1 : null;
  return { fields, errors, rows, focusRow };
}

/** Titre du document : préfixé « Erreur : » quand le formulaire est réaffiché avec des erreurs. */
export function formTitle(title: string, searchParams: FormSearchParams): string {
  const kept = getFlash<{ errors: unknown[] }>(searchParams.saisie);
  return kept !== undefined && kept.errors.length > 0 ? `Erreur : ${title}` : title;
}

/** Saisie d'un critère : gardée par le dernier envoi (jeton `saisie`), sinon la version enregistrée. */
export function reviewStateFrom(searchParams: FormSearchParams, stored: ReviewFormFields) {
  const kept = getFlash<ReviewFormState>(searchParams.saisie);
  const fields = kept?.fields ?? stored;
  const add = kept?.addNonConformity === true;
  const rows = nonConformityRows(fields, { add });
  return {
    fields,
    errors: kept?.errors ?? [],
    conflict: kept?.conflict === true,
    rows,
    // Ligne ajoutée, ou qui prend la place de la ligne retirée (sans JavaScript, spec UI.6, §3.5).
    focusRow: add ? rows.length - 1 : (kept?.rowFocus ?? null),
  };
}

/** Le formulaire d'un critère est-il réaffiché avec des erreurs ? */
export function reviewHasErrors(searchParams: FormSearchParams): boolean {
  const kept = getFlash<ReviewFormState>(searchParams.saisie);
  return kept !== undefined && kept.errors.length > 0;
}

export interface ImageSearchParams {
  [IMAGE_PARAM]?: string | string[];
  [IMAGE_STATE_PARAM]?: string | string[];
}

const IMAGE_STATUS_MESSAGES: Readonly<Record<string, string>> = {
  [IMAGE_OUTCOMES.added]: 'Image ajoutée.',
  [IMAGE_OUTCOMES.removed]: 'Image supprimée.',
};

/** Section des images (spec 5.4, §6.4) : refus du dernier envoi, message d'état d'une réussite. */
export function imageStateFrom(searchParams: ImageSearchParams): ImageFormState & {
  status: string | null;
} {
  const kept = getFlash<ImageFormState>(searchParams[IMAGE_STATE_PARAM]);
  const outcome = searchParams[IMAGE_PARAM];
  const status = typeof outcome === 'string' ? (IMAGE_STATUS_MESSAGES[outcome] ?? null) : null;
  return {
    errors: kept?.errors ?? [],
    caption: kept?.caption ?? '',
    message: kept?.message ?? null,
    status,
  };
}

/** Déclaration : saisie gardée par le dernier envoi (jeton `saisie`), sinon `initial`. */
export function statementStateFrom(
  searchParams: FormSearchParams,
  initial: StatementFormFields,
): StatementFormState {
  return (
    getFlash<StatementFormState>(searchParams.saisie) ?? {
      fields: initial,
      errors: [],
      conflict: false,
    }
  );
}
