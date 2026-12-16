import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished } from 'vitest';
import { createDirectoryArtifactStore } from '../artifacts/index.ts';
import { loadRgaaReferential } from '../referential/index.ts';
import { createAttachmentFiles, openSqliteAuditRepository } from '../store/index.ts';
import { reportInfoFixture, sampleAuditFixture } from '../store/sample-audit.fixture.ts';

// Dossier de données complet : audit, preuves, image de l'auditeur, et ce qui ne se sauvegarde pas.

export const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
export const DRAFT_ID = '1d2e3f4a-5b6c-4d7e-8f90-a1b2c3d4e5f6';
export const IMAGE_FILE = '3f2a1b0c-4d5e-4f60-8a7b-9c0d1e2f3a4b.png';
export const IMAGE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255, 10, 13]);
export const TRAP = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 1]);
export const TRAP_KEY = 'page-1/keyboard/piege.png';

const referential = loadRgaaReferential('4.1.2');

export async function temporaryDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'a11y-backup-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

/** Remplit un dossier de données ; la base reste ouverte, comme dans l'application. */
export async function filledDataDir() {
  const dataDir = await temporaryDir();
  const repository = openSqliteAuditRepository(join(dataDir, 'audits.db'));
  onTestFinished(() => repository.close());
  const artifacts = createDirectoryArtifactStore(join(dataDir, 'artifacts', AUDIT_ID));
  await artifacts.put(TRAP_KEY, TRAP);
  await repository.saveAudit({
    id: AUDIT_ID,
    name: 'Médiathèque des Tilleuls',
    audit: sampleAuditFixture(referential),
    info: reportInfoFixture(referential),
    artifacts,
  });
  await createAttachmentFiles(join(dataDir, 'attachments')).write(AUDIT_ID, IMAGE_FILE, IMAGE);
  repository.addAttachment({
    auditId: AUDIT_ID,
    pageId: 'page-1',
    criterion: '1.1',
    file: IMAGE_FILE,
    mediaType: 'image/png',
    size: IMAGE.length,
    caption: 'Logo du bandeau.',
  });
  for (const [dir, file] of [
    ['logs', 'audit-1.log'],
    ['llm-cache', 'reponse.json'],
    ['artifacts/audit-en-cours', 'capture.png'],
  ] as const) {
    await mkdir(join(dataDir, dir), { recursive: true });
    await writeFile(join(dataDir, dir, file), 'à ne pas sauvegarder');
  }
  return { dataDir, repository };
}

/** Enregistre un brouillon. */
export function addDraft(
  repository: ReturnType<typeof openSqliteAuditRepository>,
  id: string,
  name: string,
): void {
  repository.createDraft({
    id,
    name,
    auditor: 'Camille',
    plan: { pages: [{ url: 'https://exemple.fr/' }] },
    useAi: false,
    info: reportInfoFixture(referential),
  });
}
