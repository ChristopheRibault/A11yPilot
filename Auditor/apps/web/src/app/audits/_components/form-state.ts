import { getFlash } from '../../../server/flash.ts';
import {
  emptyAuditForm,
  formRows,
  nonConformityRows,
  type AuditFormFields,
  type ReviewFormFields,
} from '../../../server/services/index.ts';
import {
  IMAGE_OUTCOMES,
  IMAGE_PARAM,
  IMAGE_STATE_PARAM,
  type AuditFormState,
  type ImageFormState,
  type ReviewFormState,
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
  return { fields, errors, rows: formRows(fields, { addPage: kept?.addPage === true }) };
}

/** Titre du document : préfixé « Erreur : » quand le formulaire est réaffiché avec des erreurs. */
export function formTitle(title: string, searchParams: FormSearchParams): string {
  const kept = getFlash<AuditFormState>(searchParams.saisie);
  return kept !== undefined && kept.errors.length > 0 ? `Erreur : ${title}` : title;
}

/** Saisie d'un critère : gardée par le dernier envoi (jeton `saisie`), sinon la version enregistrée. */
export function reviewStateFrom(searchParams: FormSearchParams, stored: ReviewFormFields) {
  const kept = getFlash<ReviewFormState>(searchParams.saisie);
  const fields = kept?.fields ?? stored;
  return {
    fields,
    errors: kept?.errors ?? [],
    conflict: kept?.conflict === true,
    rows: nonConformityRows(fields, { add: kept?.addNonConformity === true }),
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
