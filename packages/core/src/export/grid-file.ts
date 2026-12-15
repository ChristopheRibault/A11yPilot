import type { RgaaReferential } from '../referential/index.ts';
import type { AuditReport } from '../store/types.ts';
import { exportFileName } from './file-name.ts';
import { gridToOds } from './grid-ods.ts';
import { gridFrom, gridRefusalMessage, type GridOptions } from './grid.ts';

export type GridFile =
  | { ok: true; name: string; data: Uint8Array<ArrayBuffer> }
  /** `message` : raison du refus, en français. */
  | { ok: false; message: string };

/** Grille officielle d'un audit, prête à télécharger ou à écrire (spec 5.7, §6). */
export function gridFileOf(
  report: AuditReport,
  referential: RgaaReferential,
  options: GridOptions,
): GridFile {
  const result = gridFrom(report, referential, options);
  if (!result.ok) {
    return { ok: false, message: gridRefusalMessage(result.reason, report.pages.length) };
  }
  return {
    ok: true,
    name: exportFileName('grille-audit', report, options.timeZone),
    data: gridToOds(result.grid),
  };
}
