import {
  ATTACHMENT_LIMITS,
  AttachmentLimitError,
  AuditStateError,
  UnknownAttachmentError,
  UnknownAuditError,
  type AttachmentMediaType,
} from '@a11y-auditor/core/store';
import type { ServiceContext } from '../context.ts';
import { attachmentFileName } from './attachment-files.ts';
import type { FieldError } from './audit-form.ts';
import { AuditNotFoundError } from './audits.ts';
import { FILE_SECURITY_HEADERS, type ServedFile } from './evidence.ts';
import { guarded } from './review-access.ts';

// Images de l'auditeur (spec 5.4, §6) : lecture et contrôle de l'envoi, ajout, suppression, lecture.
// Ni Next ni React ici (spec 5.1, §4).

export const IMAGE_FIELD_ID = 'image';
export const CAPTION_FIELD_ID = 'legende';

/** Corps d'envoi le plus lourd accepté avant lecture : 5 Mio d'image + 64 Kio (spec 5.4, §6.6). */
export const UPLOAD_MAX_REQUEST_BYTES = ATTACHMENT_LIMITS.bytes + 64 * 1024;

export const ATTACHMENT_MESSAGES = {
  missing: 'Choisissez une image.',
  format: 'Format refusé : seules les images PNG, JPEG et WebP sont acceptées.',
  tooLarge: 'Image trop lourde : 5 Mio au plus.',
  noCaption: 'Indiquez une légende.',
  captionTooLong: 'Légende trop longue : 300 caractères au plus.',
  limit: '10 images au plus par critère.',
  readOnly: 'Cet audit n’est plus à relire : les images ne peuvent plus changer.',
  gone: 'Cette image n’existe plus.',
} as const;

/** Envoi contrôlé : image, type reconnu et légende sans espaces autour. */
export interface AttachmentUpload {
  data: Uint8Array;
  mediaType: AttachmentMediaType;
  caption: string;
}

export type UploadCheck =
  { ok: true; upload: AttachmentUpload } | { ok: false; errors: FieldError[]; caption: string };

export type AttachmentResult = { ok: true } | { ok: false; errors: FieldError[]; caption: string };

export type RemoveResult = { ok: true } | { ok: false; message: string };

/** Les octets commencent-ils par `signature` à partir de `offset` ? (au-delà de la fin : `undefined`) */
const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0): boolean =>
  signature.every((byte, index) => bytes[offset + index] === byte);

const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];
const RIFF = ascii('RIFF');
const WEBP = ascii('WEBP');

/** Type reconnu par les premiers octets (spec 5.4, §6.6) ; `null` : refusé. */
export function detectImageType(bytes: Uint8Array): AttachmentMediaType | null {
  if (startsWith(bytes, PNG)) return 'image/png';
  if (startsWith(bytes, JPEG)) return 'image/jpeg';
  if (startsWith(bytes, RIFF) && startsWith(bytes, WEBP, 8)) return 'image/webp';
  return null;
}

/** `Content-Length` absent, illisible ou au-delà de `UPLOAD_MAX_REQUEST_BYTES`. */
export function uploadTooLarge(contentLength: string | null): boolean {
  if (contentLength === null || !/^\d+$/.test(contentLength)) return true;
  return Number(contentLength) > UPLOAD_MAX_REQUEST_BYTES;
}

const error = (fieldId: string, message: string): FieldError => ({ fieldId, message });

/** Lit et contrôle le formulaire d'envoi (champs `image` et `legende`). */
export async function readAttachmentUpload(formData: FormData): Promise<UploadCheck> {
  const file = formData.get(IMAGE_FIELD_ID);
  const rawCaption = formData.get(CAPTION_FIELD_ID);
  const caption = typeof rawCaption === 'string' ? rawCaption : '';
  const errors: FieldError[] = [];
  let data: Uint8Array | null = null;
  let mediaType: AttachmentMediaType | null = null;
  if (!(file instanceof File) || file.size === 0) {
    errors.push(error(IMAGE_FIELD_ID, ATTACHMENT_MESSAGES.missing));
  } else if (file.size > ATTACHMENT_LIMITS.bytes) {
    errors.push(error(IMAGE_FIELD_ID, ATTACHMENT_MESSAGES.tooLarge));
  } else {
    data = new Uint8Array(await file.arrayBuffer());
    mediaType = detectImageType(data);
    if (mediaType === null) errors.push(error(IMAGE_FIELD_ID, ATTACHMENT_MESSAGES.format));
  }
  const trimmed = caption.trim();
  if (trimmed === '') errors.push(error(CAPTION_FIELD_ID, ATTACHMENT_MESSAGES.noCaption));
  else if (trimmed.length > ATTACHMENT_LIMITS.caption) {
    errors.push(error(CAPTION_FIELD_ID, ATTACHMENT_MESSAGES.captionTooLong));
  }
  if (errors.length > 0 || data === null || mediaType === null) {
    return { ok: false, errors, caption };
  }
  return { ok: true, upload: { data, mediaType, caption: trimmed } };
}

/** Joint l'image au critère : fichier écrit, puis ligne ; fichier effacé si la ligne est refusée. */
export async function addCriterionAttachment(
  ctx: ServiceContext,
  auditId: string,
  pageId: string,
  criterion: string,
  formData: FormData,
): Promise<AttachmentResult> {
  const check = await readAttachmentUpload(formData);
  if (!check.ok) return check;
  const { data, mediaType, caption } = check.upload;
  const file = attachmentFileName(ctx.newId(), mediaType);
  await ctx.attachmentFiles.write(auditId, file, data);
  const typed = formData.get(CAPTION_FIELD_ID);
  const refused = (message: string): AttachmentResult => ({
    ok: false,
    errors: [error(IMAGE_FIELD_ID, message)],
    caption: typeof typed === 'string' ? typed : caption,
  });
  try {
    guarded(auditId, pageId, criterion, () =>
      ctx.repository.addAttachment({
        auditId,
        pageId,
        criterion,
        file,
        mediaType,
        size: data.length,
        caption,
      }),
    );
    return { ok: true };
  } catch (cause) {
    await ctx.attachmentFiles.remove(auditId, file);
    if (cause instanceof AttachmentLimitError) return refused(ATTACHMENT_MESSAGES.limit);
    if (cause instanceof AuditStateError) return refused(ATTACHMENT_MESSAGES.readOnly);
    if (cause instanceof UnknownAuditError) throw new AuditNotFoundError(auditId);
    throw cause;
  }
}

/** Identifiant d'image lu dans l'adresse : entier positif, sinon `null`. */
const attachmentIdOf = (value: string): number | null =>
  /^[1-9]\d*$/.test(value) ? Number(value) : null;

/** Supprime l'image du critère : ligne, puis fichier. */
export async function removeCriterionAttachment(
  ctx: ServiceContext,
  auditId: string,
  pageId: string,
  criterion: string,
  attachmentId: string,
): Promise<RemoveResult> {
  const gone: RemoveResult = { ok: false, message: ATTACHMENT_MESSAGES.gone };
  const id = attachmentIdOf(attachmentId);
  if (id === null) return gone;
  const attachment = ctx.repository.getAttachment(auditId, id);
  if (attachment?.pageId !== pageId || attachment.criterion !== criterion) return gone;
  try {
    ctx.repository.deleteAttachment(auditId, id);
  } catch (cause) {
    if (cause instanceof UnknownAttachmentError) return gone;
    if (cause instanceof AuditStateError)
      return { ok: false, message: ATTACHMENT_MESSAGES.readOnly };
    throw cause;
  }
  await ctx.attachmentFiles.remove(auditId, attachment.file);
  return { ok: true };
}

/** Image de cet audit (spec 5.4, §6.5) ; `null` : 404. */
export async function readAttachmentFile(
  ctx: ServiceContext,
  auditId: string,
  attachmentId: string,
): Promise<ServedFile | null> {
  const id = attachmentIdOf(attachmentId);
  const attachment = id === null ? null : ctx.repository.getAttachment(auditId, id);
  if (attachment === null) return null;
  const body = await ctx.attachmentFiles.read(auditId, attachment.file);
  if (body === null) return null;
  return {
    body,
    headers: {
      ...FILE_SECURITY_HEADERS,
      'Content-Type': attachment.mediaType,
      'Cache-Control': 'private, no-cache',
    },
  };
}
