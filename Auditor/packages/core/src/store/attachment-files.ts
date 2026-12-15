import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AttachmentMediaType } from './types.ts';

// Fichiers des images de l'auditeur (spec 5.4, §6.3) : `<dossier>/<id de l'audit>/<uuid>.<ext>`,
// séparés de l'entrepôt des preuves de l'outil (écriture unique, jamais effacé).

/** Dossier des images dans le dossier de données. */
export const ATTACHMENTS_DIRECTORY = 'attachments';

/** Fichiers des images de l'auditeur. */
export interface AttachmentFiles {
  /** Écrit un fichier neuf ; un fichier déjà présent est une erreur. */
  write(auditId: string, file: string, data: Uint8Array): Promise<void>;
  /** Contenu ; `null` si le fichier n'existe pas. */
  read(auditId: string, file: string): Promise<Uint8Array | null>;
  /** Efface ; un fichier déjà absent n'est pas une erreur. */
  remove(auditId: string, file: string): Promise<void>;
}

/** Identifiant d'audit ou nom de fichier hors du format attendu : rien n'est lu ni écrit. */
export class InvalidAttachmentPathError extends Error {
  constructor(auditId: string, file: string) {
    super(`Chemin d’image refusé : « ${auditId}/${file} ».`);
    this.name = 'InvalidAttachmentPathError';
  }
}

const EXTENSIONS: Readonly<Record<AttachmentMediaType, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const AUDIT_ID = new RegExp(`^${UUID}$`);
const FILE = new RegExp(`^${UUID}\\.(png|jpg|webp)$`);

/** Nom de fichier d'une image : `<uuid>.png`, `.jpg` ou `.webp` (jamais repris de l'envoi). */
export function attachmentFileName(uuid: string, mediaType: AttachmentMediaType): string {
  return `${uuid}.${EXTENSIONS[mediaType]}`;
}

/** Code d'une erreur système Node (`ENOENT`…). */
const errorCode = (error: unknown): unknown =>
  error instanceof Error && 'code' in error ? error.code : undefined;

/** Fichiers dans `dir` (`<A11Y_DATA_DIR>/attachments`). */
export function createAttachmentFiles(dir: string): AttachmentFiles {
  // Chemin vérifié dans la promesse : un refus est une promesse rejetée, comme une erreur du disque.
  const pathOf = async (auditId: string, file: string): Promise<string> => {
    await Promise.resolve();
    if (!AUDIT_ID.test(auditId) || !FILE.test(file)) {
      throw new InvalidAttachmentPathError(auditId, file);
    }
    return join(dir, auditId, file);
  };
  return {
    async write(auditId, file, data) {
      const path = await pathOf(auditId, file);
      await mkdir(join(dir, auditId), { recursive: true });
      await writeFile(path, data, { flag: 'wx' });
    },
    async read(auditId, file) {
      const path = await pathOf(auditId, file);
      try {
        return new Uint8Array(await readFile(path));
      } catch (error) {
        if (errorCode(error) === 'ENOENT') return null;
        throw error;
      }
    },
    async remove(auditId, file) {
      await rm(await pathOf(auditId, file), { force: true });
    },
  };
}
