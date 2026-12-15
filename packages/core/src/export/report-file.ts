import type { RgaaReferential } from '../referential/index.ts';
import { reportViewOf } from '../report/report-view.ts';
import type { Attachment, AuditReport } from '../store/types.ts';
import { exportFileName } from './file-name.ts';
import { gridRefusalMessage } from './grid.ts';
import { reportImages, reportToHtml, type EmbeddedImages } from './report-html.ts';

/** Total des images incluses dans le rapport HTML (spec 5.7, §5), avant encodage. */
export const REPORT_IMAGES_MAX_BYTES = 20 * 1024 * 1024;

export interface ReportFileOptions {
  /** Fuseau des dates affichées (IANA). */
  timeZone: string;
  /** Contenu d'une image de l'auditeur, par nom de fichier ; `null` si elle n'existe plus. */
  readImage: (file: string) => Promise<Uint8Array | null>;
  /** Défaut : `REPORT_IMAGES_MAX_BYTES`. */
  maxImageBytes?: number;
}

export type ReportFile =
  | { ok: true; name: string; data: Uint8Array<ArrayBuffer> }
  /** Audit sans résultats ; `message` en français. */
  | { ok: false; message: string };

/**
 * Images jointes, en adresses `data:`. Dès qu'une image dépasse le plafond, les suivantes ne sont plus
 * jointes ; un fichier disparu n'arrête pas les suivantes (spec 5.7, §12).
 */
async function embedImages(
  attachments: readonly Attachment[],
  readImage: ReportFileOptions['readImage'],
  maxBytes: number,
): Promise<EmbeddedImages> {
  const embedded = new Map<number, string>();
  let total = 0;
  for (const { id, file, mediaType, size } of attachments) {
    if (total + size > maxBytes) break;
    const data = await readImage(file);
    if (data === null) continue;
    total += size;
    embedded.set(id, `data:${mediaType};base64,${Buffer.from(data).toString('base64')}`);
  }
  return embedded;
}

/** Rapport HTML autonome d'un audit, prêt à télécharger ou à écrire (spec 5.7, §5). */
export async function reportFileOf(
  report: AuditReport,
  referential: RgaaReferential,
  options: ReportFileOptions,
): Promise<ReportFile> {
  if (report.status !== 'review' && report.status !== 'done') {
    return { ok: false, message: gridRefusalMessage('no_results', report.pages.length) };
  }
  const view = reportViewOf(report, referential, options.timeZone);
  const images = await embedImages(
    reportImages(view),
    options.readImage,
    options.maxImageBytes ?? REPORT_IMAGES_MAX_BYTES,
  );
  return {
    ok: true,
    name: exportFileName('rapport-audit', report, options.timeZone),
    data: new TextEncoder().encode(reportToHtml(view, images)),
  };
}
