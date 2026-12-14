import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import {
  InvalidAttachmentPathError,
  attachmentFileName,
  createAttachmentFiles,
} from './attachment-files.ts';

// Fichiers des images de l'auditeur (spec 5.4, §6.3).

const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
const UUID = '3f2a1b0c-4d5e-4f60-8a7b-9c0d1e2f3a4b';
const FILE = `${UUID}.png`;
const DATA = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

async function temporaryDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'a11y-attachments-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

describe('attachmentFileName : nom tiré d’un UUID et du type reconnu', () => {
  it('png, jpg, webp', () => {
    expect(attachmentFileName(UUID, 'image/png')).toBe(`${UUID}.png`);
    expect(attachmentFileName(UUID, 'image/jpeg')).toBe(`${UUID}.jpg`);
    expect(attachmentFileName(UUID, 'image/webp')).toBe(`${UUID}.webp`);
  });
});

describe('createAttachmentFiles : <dossier>/<audit>/<fichier>', () => {
  it('écriture, lecture, emplacement sur le disque', async () => {
    const dir = await temporaryDir();
    const files = createAttachmentFiles(dir);
    await files.write(AUDIT_ID, FILE, DATA);
    expect(await files.read(AUDIT_ID, FILE)).toEqual(DATA);
    expect(new Uint8Array(await readFile(join(dir, AUDIT_ID, FILE)))).toEqual(DATA);
  });

  it('fichier déjà présent : écriture refusée, contenu gardé', async () => {
    const files = createAttachmentFiles(await temporaryDir());
    await files.write(AUDIT_ID, FILE, DATA);
    await expect(files.write(AUDIT_ID, FILE, new Uint8Array([1]))).rejects.toThrow();
    expect(await files.read(AUDIT_ID, FILE)).toEqual(DATA);
  });

  it('fichier absent : lecture null ; effacement sans erreur', async () => {
    const files = createAttachmentFiles(await temporaryDir());
    expect(await files.read(AUDIT_ID, FILE)).toBeNull();
    await expect(files.remove(AUDIT_ID, FILE)).resolves.toBeUndefined();
  });

  it('effacement : le fichier disparaît', async () => {
    const dir = await temporaryDir();
    const files = createAttachmentFiles(dir);
    await files.write(AUDIT_ID, FILE, DATA);
    await files.remove(AUDIT_ID, FILE);
    expect(await files.read(AUDIT_ID, FILE)).toBeNull();
    expect(existsSync(join(dir, AUDIT_ID, FILE))).toBe(false);
  });

  it('identifiant d’audit ou nom de fichier hors format : InvalidAttachmentPathError, rien hors du dossier', async () => {
    const parent = await temporaryDir();
    const dir = join(parent, 'attachments');
    const files = createAttachmentFiles(dir);
    const invalid: [string, string][] = [
      ['..', FILE],
      [`../${AUDIT_ID}`, FILE],
      ['Audit', FILE],
      [AUDIT_ID, '../evil.png'],
      [AUDIT_ID, `../${FILE}`],
      [AUDIT_ID, 'photo.png'],
      [AUDIT_ID, `${UUID}.svg`],
      [AUDIT_ID, `${UUID}.PNG`],
      [AUDIT_ID, UUID],
      [AUDIT_ID, ''],
    ];
    for (const [auditId, file] of invalid) {
      const label = `${auditId}/${file}`;
      await expect(files.write(auditId, file, DATA), label).rejects.toThrow(
        InvalidAttachmentPathError,
      );
      await expect(files.read(auditId, file), label).rejects.toThrow(InvalidAttachmentPathError);
      await expect(files.remove(auditId, file), label).rejects.toThrow(InvalidAttachmentPathError);
    }
    expect(await readdir(parent)).toEqual([]);
  });
});
