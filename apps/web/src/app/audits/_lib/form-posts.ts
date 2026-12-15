import { getDataState, type ServiceContext } from '../../../server/context.ts';
import { putFlash } from '../../../server/flash.ts';
import {
  ATTACHMENT_MESSAGES,
  AuditActionError,
  AuditNotFoundError,
  IMAGE_FIELD_ID,
  addCriterionAttachment,
  removeCriterionAttachment,
  uploadTooLarge,
  cancelAudit,
  createAudit,
  deleteAudit,
  finishAudit,
  getGridFile,
  getReportFile,
  getStatementFile,
  getStatementForm,
  launchAudit,
  applyRowAction,
  parseAuditForm,
  parseRowIntent,
  quoted,
  prefillReview,
  readAuditForm,
  readReviewForm,
  readReviewIntent,
  readStatementForm,
  removeNonConformity,
  reopenAudit,
  reviewPaths,
  ReviewNotFoundError,
  saveCriterionReview,
  saveStatementForm,
  STATEMENT_FILE_NAME,
  updateAudit,
  type AuditFormFields,
  type ExportFile,
  type FieldError,
  type ReviewFormFields,
  type StatementFormFields,
} from '../../../server/services/index.ts';

// Envois des formulaires (spec 5.2, §7) : formulaires HTML ordinaires (`method="post"` et adresse
// explicite) reçus par des Route Handlers. Les Server Actions de React écrivent `action=""`, refusé
// par le validateur HTML (critère 8.2). Chaque envoi lit le formulaire, appelle un service, redirige.

/** Saisies, erreurs et lignes à afficher, gardées entre deux envois (`server/flash.ts`). */
export interface AuditFormState {
  fields: AuditFormFields;
  errors: FieldError[];
  addPage: boolean;
  /**
   * Après une action sur les lignes (spec UI.2, §9.3) : ligne dont l'adresse reçoit le focus ; les
   * lignes ne sont alors pas complétées jusqu'à 3.
   */
  rowFocus?: number | null;
}

/** Saisie d'un critère gardée entre deux envois (spec 5.3, §6.3). */
export interface ReviewFormState {
  fields: ReviewFormFields;
  errors: FieldError[];
  /** « Ajouter une non-conformité » : une ligne vierge de plus. */
  addNonConformity: boolean;
  /** « Retirer la non-conformité n » : rang de la ligne qui reçoit le focus (spec UI.6, §3.5). */
  rowFocus?: number;
  /** Révision dépassée : la version enregistrée est montrée à côté. */
  conflict: boolean;
}

/** Paramètre de l'adresse après un enregistrement : critère enregistré. */
export const SAVED_PARAM = 'enregistre';

/** Envoi d'image refusé (spec 5.4, §6.4) : erreurs et légende, ou message (suppression). */
export interface ImageFormState {
  errors: FieldError[];
  caption: string;
  message: string | null;
}

/** Paramètres de l'adresse après un envoi d'image : issue (`ajoutee`, `supprimee`), refus gardé. */
export const IMAGE_PARAM = 'image';
export const IMAGE_STATE_PARAM = 'image-saisie';
export const IMAGE_OUTCOMES = { added: 'ajoutee', removed: 'supprimee' } as const;

/** Refus d'une action, affiché sur la vue d'ensemble. */
export interface ActionNotice {
  message: string;
  runningAuditId: string | null;
}

import { ADD_PAGE_INTENT } from './intents.ts';
import { AUDIT_LIST_HREF } from '../../../paths.ts';

export { ADD_PAGE_INTENT };

/** Adresses des envois. */
export const postPaths = {
  create: '/audits/nouveau/envoi',
  update: (id: string) => `/audits/${id}/modifier/envoi`,
  delete: (id: string) => `/audits/${id}/supprimer/envoi`,
  launch: (id: string) => `/audits/${id}/lancer`,
  cancel: (id: string) => `/audits/${id}/arreter`,
};

/** Adresse où aller après l'envoi. */
type Outcome = string;

const formPath = (auditId: string | null) =>
  auditId === null ? '/audits/nouveau' : `/audits/${auditId}/modifier`;

/** Formulaire réaffiché avec ses saisies (erreurs, ou une ligne de plus). */
const redisplay = (auditId: string | null, state: AuditFormState): Outcome =>
  `${formPath(auditId)}?saisie=${putFlash(state)}`;

/** Action sur un audit : inconnu → sa vue (404) ; refus → message sur sa vue d'ensemble. */
function onAudit(auditId: string, work: (ctx: ServiceContext) => Outcome): Outcome {
  const state = getDataState();
  if (state.kind !== 'ready') return AUDIT_LIST_HREF;
  try {
    return work(state.context);
  } catch (error) {
    if (error instanceof AuditNotFoundError) return `/audits/${auditId}`;
    if (error instanceof AuditActionError) {
      const notice: ActionNotice = {
        message: error.message,
        runningAuditId: error.runningAuditId,
      };
      return `/audits/${auditId}?message=${putFlash(notice)}`;
    }
    throw error;
  }
}

const addPageRequested = (formData: FormData) => formData.get('intent') === ADD_PAGE_INTENT;

/** Action sur une ligne de pages (sans JavaScript) : formulaire réaffiché, rien d'enregistré. */
function rowActionState(fields: AuditFormFields, formData: FormData): AuditFormState | null {
  const action = parseRowIntent(formData.get('intent'));
  if (action === null) return null;
  const result = applyRowAction(fields, action);
  return { fields: result.fields, errors: [], addPage: false, rowFocus: result.focusRow };
}

export function postCreate(formData: FormData): Outcome {
  const fields = readAuditForm(formData);
  if (addPageRequested(formData)) return redisplay(null, { fields, errors: [], addPage: true });
  const rowAction = rowActionState(fields, formData);
  if (rowAction !== null) return redisplay(null, rowAction);
  // Formulaire invalide : rien n'est créé, pas même la base.
  const parsed = parseAuditForm(fields);
  if (!parsed.ok) return redisplay(null, { fields, errors: parsed.errors, addPage: false });
  const state = getDataState({ create: true });
  if (state.kind !== 'ready') return '/audits/nouveau';
  const result = createAudit(state.context, fields);
  return result.ok
    ? `/audits/${result.id}`
    : redisplay(null, { fields, errors: result.errors, addPage: false });
}

export function postUpdate(auditId: string, formData: FormData): Outcome {
  const fields = readAuditForm(formData);
  if (addPageRequested(formData)) return redisplay(auditId, { fields, errors: [], addPage: true });
  const rowAction = rowActionState(fields, formData);
  if (rowAction !== null) return redisplay(auditId, rowAction);
  return onAudit(auditId, (ctx) => {
    const result = updateAudit(ctx, auditId, fields);
    return result.ok
      ? `/audits/${auditId}`
      : redisplay(auditId, { fields, errors: result.errors, addPage: false });
  });
}

/** Message de la liste après une action (spec UI.3, §5.3), gardé par `server/flash.ts`. */
export interface ListNotice {
  message: string;
}

/** Paramètre de l'adresse de la liste qui porte le jeton du message. */
export const LIST_NOTICE_PARAM = 'message';

export const postDelete = (auditId: string): Outcome =>
  onAudit(auditId, (ctx) => {
    const title = deleteAudit(ctx, auditId);
    const notice: ListNotice = { message: `Brouillon ${quoted(title)} supprimé.` };
    return `${AUDIT_LIST_HREF}?${LIST_NOTICE_PARAM}=${putFlash(notice)}`;
  });

export const postLaunch = (auditId: string): Outcome =>
  onAudit(auditId, (ctx) => {
    launchAudit(ctx, auditId);
    return `/audits/${auditId}`;
  });

export const postCancel = (auditId: string): Outcome =>
  onAudit(auditId, (ctx) => {
    cancelAudit(ctx, auditId);
    return `/audits/${auditId}`;
  });

/** « Terminer l'audit » (spec 5.5, §5.1) : refus affiché sur la vue d'ensemble. */
export const postFinish = (auditId: string): Outcome =>
  onAudit(auditId, (ctx) => {
    finishAudit(ctx, auditId);
    return `/audits/${auditId}`;
  });

/** « Reprendre la relecture » (spec 5.5, §5.1). */
export const postReopen = (auditId: string): Outcome =>
  onAudit(auditId, (ctx) => {
    reopenAudit(ctx, auditId);
    return `/audits/${auditId}`;
  });

/** Saisie de la déclaration gardée entre deux envois (spec 5.6, §5). */
export interface StatementFormState {
  fields: StatementFormFields;
  errors: FieldError[];
  /** Révision dépassée : enregistrer de nouveau remplacera la version enregistrée. */
  conflict: boolean;
}

/** Envoi des informations de la déclaration (spec 5.6, §5). */
export const postStatement = (auditId: string, formData: FormData): Outcome =>
  onAudit(auditId, (ctx) => {
    const fields = readStatementForm(formData);
    const result = saveStatementForm(ctx, auditId, fields);
    if (result.ok) return reviewPaths.statement(auditId);
    const { errors, conflict } = result;
    const revision = conflict ? getStatementForm(ctx, auditId).fields.revision : fields.revision;
    const state: StatementFormState = { fields: { ...fields, revision }, errors, conflict };
    return `${reviewPaths.editStatement(auditId)}?saisie=${putFlash(state)}`;
  });

/**
 * Fichier de la déclaration (spec 5.6, §5.2) ; indisponible ou incomplète : retour à l'aperçu, qui dit
 * ce qui manque.
 */
export function downloadStatement(auditId: string): Response {
  const state = getDataState();
  if (state.kind !== 'ready') return redirect(AUDIT_LIST_HREF);
  let html: string | null = null;
  try {
    html = getStatementFile(state.context, auditId);
  } catch (error) {
    // Audit inconnu : l'aperçu répond 404.
    if (!(error instanceof AuditNotFoundError)) throw error;
  }
  if (html === null) return redirect(reviewPaths.statement(auditId));
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `attachment; filename="${STATEMENT_FILE_NAME}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/** Grille officielle (spec 5.7, §6.1) ; impossible : retour au rapport, qui en donne la raison. */
export function downloadGrid(auditId: string): Response {
  const state = getDataState();
  if (state.kind !== 'ready') return redirect(AUDIT_LIST_HREF);
  let file: ExportFile | null = null;
  try {
    file = getGridFile(state.context, auditId);
  } catch (error) {
    // Audit inconnu : l'écran du rapport répond 404.
    if (!(error instanceof AuditNotFoundError)) throw error;
  }
  if (file === null) return redirect(reviewPaths.report(auditId));
  return downloadResponse(file, 'application/vnd.oasis.opendocument.spreadsheet');
}

const downloadResponse = (file: ExportFile, contentType: string): Response =>
  new Response(file.data, {
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${file.name}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });

/** Rapport HTML autonome (spec 5.7, §6.1) ; audit inconnu : l'écran du rapport répond 404. */
export async function downloadReport(auditId: string): Promise<Response> {
  const state = getDataState();
  if (state.kind !== 'ready') return redirect(AUDIT_LIST_HREF);
  try {
    return downloadResponse(
      await getReportFile(state.context, auditId),
      'text/html; charset=utf-8',
    );
  } catch (error) {
    if (!(error instanceof AuditNotFoundError)) throw error;
    return redirect(reviewPaths.report(auditId));
  }
}

/**
 * Envoi de la saisie d'un critère (spec 5.3, §6.3) : boutons de reprise et « Ajouter » réaffichent le
 * formulaire prérempli ; « Enregistrer » enregistre, puis revient au critère (ou au suivant).
 */
export function postReview(
  auditId: string,
  pageId: string,
  criterion: string,
  formData: FormData,
): Outcome {
  const self = reviewPaths.criterion(auditId, pageId, criterion);
  const redisplay = (state: ReviewFormState) => `${self}?saisie=${putFlash(state)}`;
  const fields = readReviewForm(formData);
  const intent = readReviewIntent(formData);
  if (intent.kind === 'add-non-conformity') {
    return redisplay({ fields, errors: [], addNonConformity: true, conflict: false });
  }
  if (intent.kind === 'remove-non-conformity') {
    const kept = removeNonConformity(fields, intent.index);
    const last = Math.max(0, kept.nonConformities.length - 1);
    return redisplay({
      fields: kept,
      errors: [],
      addNonConformity: false,
      rowFocus: Math.min(intent.index, last),
      conflict: false,
    });
  }
  const state = getDataState();
  if (state.kind !== 'ready') return AUDIT_LIST_HREF;
  try {
    if (intent.kind !== 'save') {
      const prefilled = prefillReview(state.context, auditId, pageId, criterion, fields, intent);
      return redisplay({ fields: prefilled, errors: [], addNonConformity: false, conflict: false });
    }
    const result = saveCriterionReview(state.context, auditId, pageId, criterion, fields);
    if (!result.ok) {
      const revision =
        result.conflict === null ? fields.revision : String(result.conflict.revision);
      return redisplay({
        fields: { ...fields, revision },
        errors: result.errors,
        addNonConformity: false,
        conflict: result.conflict !== null,
      });
    }
    const target = intent.next && result.nextHref !== null ? result.nextHref : self;
    return `${target}?${SAVED_PARAM}=${encodeURIComponent(criterion)}`;
  } catch (error) {
    // Audit, page ou critère inconnu : l'écran du critère répond 404.
    if (error instanceof AuditNotFoundError || error instanceof ReviewNotFoundError) return self;
    throw error;
  }
}

/** Retour à la section des images de l'écran du critère, avec l'issue ou le refus. */
function imagesOutcome(
  auditId: string,
  pageId: string,
  criterion: string,
  result: { outcome: string } | ImageFormState,
): Outcome {
  const self = reviewPaths.criterion(auditId, pageId, criterion);
  const query =
    'outcome' in result
      ? `${IMAGE_PARAM}=${result.outcome}`
      : `${IMAGE_STATE_PARAM}=${putFlash(result)}`;
  return `${self}?${query}#images`;
}

/** Envoi d'une image (spec 5.4, §6.4) : enregistrée aussitôt, puis retour à la section. */
export async function postAddImage(
  auditId: string,
  pageId: string,
  criterion: string,
  formData: FormData,
): Promise<Outcome> {
  const state = getDataState();
  if (state.kind !== 'ready') return AUDIT_LIST_HREF;
  try {
    const result = await addCriterionAttachment(
      state.context,
      auditId,
      pageId,
      criterion,
      formData,
    );
    return imagesOutcome(
      auditId,
      pageId,
      criterion,
      result.ok
        ? { outcome: IMAGE_OUTCOMES.added }
        : { errors: result.errors, caption: result.caption, message: null },
    );
  } catch (error) {
    if (error instanceof AuditNotFoundError || error instanceof ReviewNotFoundError) {
      return reviewPaths.criterion(auditId, pageId, criterion);
    }
    throw error;
  }
}

/** Corps trop lourd, refusé avant lecture (spec 5.4, §6.6). */
export const imageTooLarge = (auditId: string, pageId: string, criterion: string): Outcome =>
  imagesOutcome(auditId, pageId, criterion, {
    errors: [{ fieldId: IMAGE_FIELD_ID, message: ATTACHMENT_MESSAGES.tooLarge }],
    caption: '',
    message: null,
  });

/** Suppression d'une image (spec 5.4, §6.4) : aussitôt, puis retour à la section. */
export async function postRemoveImage(
  auditId: string,
  pageId: string,
  criterion: string,
  attachmentId: string,
): Promise<Outcome> {
  const state = getDataState();
  if (state.kind !== 'ready') return AUDIT_LIST_HREF;
  const result = await removeCriterionAttachment(
    state.context,
    auditId,
    pageId,
    criterion,
    attachmentId,
  );
  return imagesOutcome(
    auditId,
    pageId,
    criterion,
    result.ok
      ? { outcome: IMAGE_OUTCOMES.removed }
      : { errors: [], caption: '', message: result.message },
  );
}

/**
 * Envoi venu d'une page de l'application ? Next ne vérifie l'origine que pour les Server Actions :
 * ici, l'en-tête `Origin` doit être celui de l'application (protection contre les envois d'autres sites).
 */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  return origin !== null && host !== null && new URL(origin).host === host;
}

const redirect = (location: Outcome) => new Response(null, { status: 303, headers: { location } });

const forbidden = () => new Response('Envoi refusé : origine inconnue.', { status: 403 });

/** Route Handler d'un envoi : origine vérifiée, puis redirection 303 vers l'écran suivant. */
export async function handlePost(
  request: Request,
  work: (formData: FormData) => Outcome | Promise<Outcome>,
): Promise<Response> {
  if (!sameOrigin(request)) return forbidden();
  return redirect(await work(await request.formData()));
}

/**
 * Route Handler d'un envoi de fichier : origine vérifiée, puis taille annoncée du corps (refus avant
 * lecture, `tooLarge`), puis `work`.
 */
export async function handleUpload(
  request: Request,
  tooLarge: () => Outcome,
  work: (formData: FormData) => Promise<Outcome>,
): Promise<Response> {
  if (!sameOrigin(request)) return forbidden();
  if (uploadTooLarge(request.headers.get('content-length'))) return redirect(tooLarge());
  return redirect(await work(await request.formData()));
}
