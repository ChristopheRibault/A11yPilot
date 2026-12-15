import {
  AuditStateError,
  createMemoryArtifactStore,
  loadRgaaReferential,
  openSqliteAuditRepository,
  type AuditRepository,
} from '@a11y-auditor/core/store';
import { reportInfoFixture, sampleAuditFixture } from '@a11y-auditor/core/testing/unit';
import { describe, expect, it, onTestFinished } from 'vitest';
import { testContext, type MemoryAttachmentFiles } from '../testing.ts';
import type { AttachmentFiles } from './attachment-files.ts';
import {
  ATTACHMENT_MESSAGES,
  CAPTION_FIELD_ID,
  IMAGE_FIELD_ID,
  UPLOAD_MAX_REQUEST_BYTES,
  addCriterionAttachment,
  detectImageType,
  readAttachmentFile,
  readAttachmentUpload,
  removeCriterionAttachment,
  uploadTooLarge,
} from './attachments.ts';
import { AuditNotFoundError } from './audits.ts';
import { FILE_SECURITY_HEADERS } from './evidence.ts';
import { ReviewNotFoundError } from './review.ts';

// Images de l'auditeur (spec 5.4, §6) : reconnaissance du format, contrôle de l'envoi, ajout,
// suppression, lecture.

const referential = loadRgaaReferential('4.1.2');
const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
const OTHER_ID = '0b7e2a4c-8d1f-4e3a-b5c6-7d8e9f0a1b2c';
const MIB = 1024 * 1024;

const bytes = (...values: (number | string)[]) =>
  new Uint8Array(
    values.flatMap((v) => (typeof v === 'string' ? [...v].map((c) => c.charCodeAt(0)) : [v])),
  );
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13);
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 16, 'JFIF');
const WEBP = bytes('RIFF', 36, 0, 0, 0, 'WEBP', 'VP8 ');
const PDF = bytes('%PDF-1.7\n');
const SVG = bytes('<svg xmlns="http://www.w3.org/2000/svg"></svg>');

/** Fichier de `size` octets qui commence par `head`. */
function sized(head: Uint8Array, size: number): Uint8Array {
  const data = new Uint8Array(size);
  data.set(head.subarray(0, Math.min(head.length, size)));
  return data;
}

/** Formulaire d'envoi : image (fichier, ou texte si `image` est une chaîne) et légende. */
function uploadForm(
  image: Uint8Array | string | null,
  caption: string | null = 'Logo du bandeau.',
  name = 'capture.png',
  type = 'image/png',
): FormData {
  const form = new FormData();
  if (typeof image === 'string') form.set(IMAGE_FIELD_ID, image);
  else if (image !== null)
    form.set(IMAGE_FIELD_ID, new File([new Uint8Array(image)], name, { type }));
  if (caption !== null) form.set(CAPTION_FIELD_ID, caption);
  return form;
}

describe('detectImageType : premiers octets (spec 5.4, §6.6)', () => {
  it('PNG, JPEG, WebP reconnus', () => {
    expect(detectImageType(PNG)).toBe('image/png');
    expect(detectImageType(JPEG)).toBe('image/jpeg');
    expect(detectImageType(WEBP)).toBe('image/webp');
  });

  it('SVG, PDF, autre RIFF (WAV), fichier vide ou trop court : null', () => {
    expect(detectImageType(SVG)).toBeNull();
    expect(detectImageType(PDF)).toBeNull();
    expect(detectImageType(bytes('RIFF', 36, 0, 0, 0, 'WAVE', 'fmt '))).toBeNull();
    expect(detectImageType(new Uint8Array())).toBeNull();
    expect(detectImageType(PNG.subarray(0, 7))).toBeNull();
    expect(detectImageType(JPEG.subarray(0, 2))).toBeNull();
    // 11 octets : « RIFF », taille, « WEB » : la signature WebP est incomplète.
    expect(detectImageType(WEBP.subarray(0, 11))).toBeNull();
  });
});

describe('uploadTooLarge : taille annoncée du corps (spec 5.4, §6.6)', () => {
  it('absente, vide, illisible ou négative : refus', () => {
    for (const value of [null, '', 'abc', '-1', '1e3', '12 ']) {
      expect(uploadTooLarge(value), String(value)).toBe(true);
    }
  });

  it('5 Mio + 64 Kio au plus', () => {
    expect(UPLOAD_MAX_REQUEST_BYTES).toBe(5 * MIB + 64 * 1024);
    expect(uploadTooLarge('0')).toBe(false);
    expect(uploadTooLarge('1000')).toBe(false);
    expect(uploadTooLarge(String(UPLOAD_MAX_REQUEST_BYTES))).toBe(false);
    expect(uploadTooLarge(String(UPLOAD_MAX_REQUEST_BYTES + 1))).toBe(true);
  });
});

describe('readAttachmentUpload : contrôle de l’envoi (spec 5.4, §6.4)', () => {
  it('image valide : type reconnu, contenu, légende sans espaces autour', async () => {
    expect(await readAttachmentUpload(uploadForm(PNG, '  Logo du bandeau.  '))).toEqual({
      ok: true,
      upload: { data: PNG, mediaType: 'image/png', caption: 'Logo du bandeau.' },
    });
    expect(await readAttachmentUpload(uploadForm(WEBP, 'Carte', 'carte.webp'))).toMatchObject({
      ok: true,
      upload: { mediaType: 'image/webp' },
    });
  });

  it('type annoncé et nom ignorés : seuls les premiers octets comptent', async () => {
    expect(
      await readAttachmentUpload(uploadForm(JPEG, 'Photo', 'photo.png', 'image/png')),
    ).toMatchObject({ ok: true, upload: { mediaType: 'image/jpeg' } });
    expect(await readAttachmentUpload(uploadForm(PDF, 'Doc', 'photo.png', 'image/png'))).toEqual({
      ok: false,
      errors: [{ fieldId: IMAGE_FIELD_ID, message: ATTACHMENT_MESSAGES.format }],
      caption: 'Doc',
    });
  });

  it('aucune image : champ absent, fichier vide, texte à la place du fichier', async () => {
    const missing = [{ fieldId: IMAGE_FIELD_ID, message: 'Choisissez une image.' }];
    for (const form of [
      uploadForm(null),
      uploadForm(new Uint8Array(), 'Logo du bandeau.', ''),
      uploadForm('capture.png'),
    ]) {
      expect(await readAttachmentUpload(form)).toEqual({
        ok: false,
        errors: missing,
        caption: 'Logo du bandeau.',
      });
    }
  });

  it('SVG refusé', async () => {
    expect(
      await readAttachmentUpload(uploadForm(SVG, 'Logo', 'logo.svg', 'image/svg+xml')),
    ).toMatchObject({
      ok: false,
      errors: [{ fieldId: IMAGE_FIELD_ID, message: ATTACHMENT_MESSAGES.format }],
    });
  });

  it('5 Mio acceptés ; au-delà, trop lourde (contrôlé avant le format)', async () => {
    expect(await readAttachmentUpload(uploadForm(sized(PNG, 5 * MIB)))).toMatchObject({ ok: true });
    for (const head of [PNG, PDF]) {
      expect(await readAttachmentUpload(uploadForm(sized(head, 5 * MIB + 1)))).toMatchObject({
        ok: false,
        errors: [{ fieldId: IMAGE_FIELD_ID, message: 'Image trop lourde : 5 Mio au plus.' }],
      });
    }
  });

  it('légende absente, vide ou faite d’espaces ; trop longue ; 300 caractères acceptés', async () => {
    for (const caption of [null, '', '   ']) {
      expect(await readAttachmentUpload(uploadForm(PNG, caption))).toEqual({
        ok: false,
        errors: [{ fieldId: CAPTION_FIELD_ID, message: 'Indiquez une légende.' }],
        caption: caption ?? '',
      });
    }
    expect(await readAttachmentUpload(uploadForm(PNG, 'é'.repeat(301)))).toMatchObject({
      ok: false,
      errors: [
        { fieldId: CAPTION_FIELD_ID, message: 'Légende trop longue : 300 caractères au plus.' },
      ],
    });
    expect(await readAttachmentUpload(uploadForm(PNG, ` ${'é'.repeat(300)} `))).toMatchObject({
      ok: true,
    });
  });

  it('deux erreurs : image puis légende ; légende rendue telle que saisie', async () => {
    expect(await readAttachmentUpload(uploadForm(PDF, '  '))).toEqual({
      ok: false,
      errors: [
        { fieldId: IMAGE_FIELD_ID, message: ATTACHMENT_MESSAGES.format },
        { fieldId: CAPTION_FIELD_ID, message: ATTACHMENT_MESSAGES.noCaption },
      ],
      caption: '  ',
    });
  });

  it('messages (spec 5.4, §6.4)', () => {
    expect(ATTACHMENT_MESSAGES).toEqual({
      missing: 'Choisissez une image.',
      format: 'Format refusé : seules les images PNG, JPEG et WebP sont acceptées.',
      tooLarge: 'Image trop lourde : 5 Mio au plus.',
      noCaption: 'Indiquez une légende.',
      captionTooLong: 'Légende trop longue : 300 caractères au plus.',
      limit: '10 images au plus par critère.',
      readOnly: 'Cet audit n’est plus à relire : les images ne peuvent plus changer.',
      gone: 'Cette image n’existe plus.',
    });
  });
});

/** Base en mémoire avec l'audit de fixture « à relire » ; images en mémoire. */
async function setup(wrap: (repository: AuditRepository) => AuditRepository = (r) => r) {
  const repository = openSqliteAuditRepository(':memory:', {
    now: () => new Date('2026-12-14T09:00:00.000Z'),
  });
  onTestFinished(() => repository.close());
  await repository.saveAudit({
    id: AUDIT_ID,
    name: 'Médiathèque des Tilleuls',
    auditor: 'Camille',
    audit: sampleAuditFixture(referential),
    info: reportInfoFixture(referential),
    artifacts: createMemoryArtifactStore(),
  });
  const ctx = testContext(wrap(repository));
  const files = ctx.attachmentFiles as MemoryAttachmentFiles;
  return { ctx, repository, files };
}

const FIRST_FILE = '00000000-0000-4000-8000-000000000001';

describe('addCriterionAttachment : ajout (spec 5.4, §6.3 et §6.4)', () => {
  it('fichier écrit sous un nom tiré au hasard, ligne enregistrée, légende sans espaces autour', async () => {
    const { ctx, repository, files } = await setup();
    const result = await addCriterionAttachment(
      ctx,
      AUDIT_ID,
      'page-1',
      '1.1',
      uploadForm(PNG, ' Logo du bandeau. ', '../../secret.png'),
    );
    expect(result).toEqual({ ok: true });
    expect(repository.listAttachments(AUDIT_ID, 'page-1', '1.1')).toEqual([
      {
        id: expect.any(Number) as number,
        pageId: 'page-1',
        criterion: '1.1',
        file: `${FIRST_FILE}.png`,
        mediaType: 'image/png',
        size: PNG.length,
        caption: 'Logo du bandeau.',
        createdAt: '2026-12-14T09:00:00.000Z',
      },
    ]);
    expect([...files.files.keys()]).toEqual([`${AUDIT_ID}/${FIRST_FILE}.png`]);
    expect(files.files.get(`${AUDIT_ID}/${FIRST_FILE}.png`)).toEqual(PNG);
  });

  it('JPEG → .jpg, WebP → .webp', async () => {
    const { ctx, repository } = await setup();
    await addCriterionAttachment(ctx, AUDIT_ID, 'page-1', '1.1', uploadForm(JPEG));
    await addCriterionAttachment(ctx, AUDIT_ID, 'page-1', '1.1', uploadForm(WEBP));
    expect(repository.listAttachments(AUDIT_ID, 'page-1', '1.1').map((a) => a.file)).toEqual([
      '00000000-0000-4000-8000-000000000001.jpg',
      '00000000-0000-4000-8000-000000000002.webp',
    ]);
  });

  it('envoi refusé : erreurs et légende rendues, rien n’est écrit', async () => {
    const { ctx, repository, files } = await setup();
    expect(
      await addCriterionAttachment(ctx, AUDIT_ID, 'page-1', '1.1', uploadForm(PDF, 'x')),
    ).toEqual({
      ok: false,
      errors: [{ fieldId: IMAGE_FIELD_ID, message: ATTACHMENT_MESSAGES.format }],
      caption: 'x',
    });
    expect(repository.listAttachments(AUDIT_ID, 'page-1', '1.1')).toEqual([]);
    expect(files.files.size).toBe(0);
  });

  it('11e image : refusée sur le champ image, fichier effacé', async () => {
    const { ctx, repository, files } = await setup();
    for (let n = 0; n < 10; n++) {
      expect(await addCriterionAttachment(ctx, AUDIT_ID, 'page-1', '1.1', uploadForm(PNG))).toEqual(
        {
          ok: true,
        },
      );
    }
    expect(
      await addCriterionAttachment(ctx, AUDIT_ID, 'page-1', '1.1', uploadForm(PNG, 'Onzième')),
    ).toEqual({
      ok: false,
      errors: [{ fieldId: IMAGE_FIELD_ID, message: '10 images au plus par critère.' }],
      caption: 'Onzième',
    });
    expect(repository.listAttachments(AUDIT_ID, 'page-1', '1.1')).toHaveLength(10);
    expect(files.files.size).toBe(10);
  });

  it('audit qui n’est plus « à relire » : message, fichier effacé', async () => {
    const { ctx, files } = await setup((repository) => ({
      ...repository,
      addAttachment: () => {
        throw new AuditStateError(AUDIT_ID, 'done', 'joindre une image');
      },
    }));
    expect(await addCriterionAttachment(ctx, AUDIT_ID, 'page-1', '1.1', uploadForm(PNG))).toEqual({
      ok: false,
      errors: [{ fieldId: IMAGE_FIELD_ID, message: ATTACHMENT_MESSAGES.readOnly }],
      caption: 'Logo du bandeau.',
    });
    expect(files.files.size).toBe(0);
  });

  it('page ou critère inconnus → ReviewNotFoundError ; audit inconnu → AuditNotFoundError ; rien n’est écrit', async () => {
    const { ctx, files } = await setup();
    await expect(
      addCriterionAttachment(ctx, AUDIT_ID, 'page-2', '1.1', uploadForm(PNG)),
    ).rejects.toThrow(ReviewNotFoundError);
    await expect(
      addCriterionAttachment(ctx, AUDIT_ID, 'page-1', '14.1', uploadForm(PNG)),
    ).rejects.toThrow(ReviewNotFoundError);
    await expect(
      addCriterionAttachment(ctx, OTHER_ID, 'page-1', '1.1', uploadForm(PNG)),
    ).rejects.toThrow(AuditNotFoundError);
    expect(files.files.size).toBe(0);
  });

  it('autre échec de la base : erreur propagée, fichier effacé', async () => {
    const { ctx, files } = await setup((repository) => ({
      ...repository,
      addAttachment: () => {
        throw new Error('disque plein');
      },
    }));
    await expect(
      addCriterionAttachment(ctx, AUDIT_ID, 'page-1', '1.1', uploadForm(PNG)),
    ).rejects.toThrow('disque plein');
    expect(files.files.size).toBe(0);
  });

  it('échec de l’écriture du fichier : erreur propagée, aucune ligne', async () => {
    const { ctx, repository } = await setup();
    const failing: AttachmentFiles = {
      write: () => Promise.reject(new Error('écriture impossible')),
      read: () => Promise.resolve(null),
      remove: () => Promise.resolve(),
    };
    await expect(
      addCriterionAttachment(
        { ...ctx, attachmentFiles: failing },
        AUDIT_ID,
        'page-1',
        '1.1',
        uploadForm(PNG),
      ),
    ).rejects.toThrow('écriture impossible');
    expect(repository.listAttachments(AUDIT_ID, 'page-1', '1.1')).toEqual([]);
  });
});

describe('removeCriterionAttachment : suppression (spec 5.4, §6.1 et §8)', () => {
  async function withImage() {
    const setupResult = await setup();
    await addCriterionAttachment(setupResult.ctx, AUDIT_ID, 'page-1', '1.1', uploadForm(PNG));
    const [image] = setupResult.repository.listAttachments(AUDIT_ID, 'page-1', '1.1');
    if (image === undefined) throw new Error('image attendue');
    return { ...setupResult, image };
  }

  it('ligne puis fichier supprimés', async () => {
    const { ctx, repository, files, image } = await withImage();
    expect(
      await removeCriterionAttachment(ctx, AUDIT_ID, 'page-1', '1.1', String(image.id)),
    ).toEqual({ ok: true });
    expect(repository.listAttachments(AUDIT_ID, 'page-1', '1.1')).toEqual([]);
    expect(files.files.size).toBe(0);
  });

  it('fichier déjà absent : suppression réussie', async () => {
    const { ctx, repository, files, image } = await withImage();
    files.files.clear();
    expect(
      await removeCriterionAttachment(ctx, AUDIT_ID, 'page-1', '1.1', String(image.id)),
    ).toEqual({ ok: true });
    expect(repository.listAttachments(AUDIT_ID, 'page-1', '1.1')).toEqual([]);
  });

  it('image déjà supprimée, d’un autre critère ou d’une autre page, identifiant illisible : « n’existe plus »', async () => {
    const { ctx, repository, files, image } = await withImage();
    const gone = { ok: false, message: 'Cette image n’existe plus.' };
    const id = String(image.id);
    expect(await removeCriterionAttachment(ctx, AUDIT_ID, 'page-1', '3.2', id)).toEqual(gone);
    expect(await removeCriterionAttachment(ctx, AUDIT_ID, 'page-3', '1.1', id)).toEqual(gone);
    expect(await removeCriterionAttachment(ctx, OTHER_ID, 'page-1', '1.1', id)).toEqual(gone);
    for (const bad of ['abc', '0', '-1', '1.5', '', `${id}x`]) {
      expect(await removeCriterionAttachment(ctx, AUDIT_ID, 'page-1', '1.1', bad), bad).toEqual(
        gone,
      );
    }
    expect(repository.listAttachments(AUDIT_ID, 'page-1', '1.1')).toEqual([image]);
    expect(files.files.size).toBe(1);
    await removeCriterionAttachment(ctx, AUDIT_ID, 'page-1', '1.1', id);
    expect(await removeCriterionAttachment(ctx, AUDIT_ID, 'page-1', '1.1', id)).toEqual(gone);
  });

  it('audit qui n’est plus « à relire » : message, image et fichier gardés', async () => {
    const { repository, files, image } = await withImage();
    const readOnly = testContext(
      {
        ...repository,
        deleteAttachment: () => {
          throw new AuditStateError(AUDIT_ID, 'done', 'supprimer une image');
        },
      },
      { attachmentFiles: files },
    );
    expect(
      await removeCriterionAttachment(readOnly, AUDIT_ID, 'page-1', '1.1', String(image.id)),
    ).toEqual({ ok: false, message: ATTACHMENT_MESSAGES.readOnly });
    expect(repository.listAttachments(AUDIT_ID, 'page-1', '1.1')).toEqual([image]);
    expect(files.files.size).toBe(1);
  });
});

describe('readAttachmentFile : lecture d’une image (spec 5.4, §6.5)', () => {
  it('type enregistré, en-têtes de sécurité, pas de cache durable', async () => {
    const { ctx, repository } = await setup();
    await addCriterionAttachment(ctx, AUDIT_ID, 'page-1', '1.1', uploadForm(JPEG));
    const [image] = repository.listAttachments(AUDIT_ID, 'page-1', '1.1');
    expect(await readAttachmentFile(ctx, AUDIT_ID, String(image?.id))).toEqual({
      body: JPEG,
      headers: {
        ...FILE_SECURITY_HEADERS,
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'private, no-cache',
      },
    });
  });

  it('autre audit, identifiant inconnu ou illisible, fichier manquant : null', async () => {
    const { ctx, repository, files } = await setup();
    await addCriterionAttachment(ctx, AUDIT_ID, 'page-1', '1.1', uploadForm(PNG));
    const [image] = repository.listAttachments(AUDIT_ID, 'page-1', '1.1');
    const id = String(image?.id);
    expect(await readAttachmentFile(ctx, OTHER_ID, id)).toBeNull();
    expect(await readAttachmentFile(ctx, AUDIT_ID, '999')).toBeNull();
    expect(await readAttachmentFile(ctx, AUDIT_ID, 'abc')).toBeNull();
    files.files.clear();
    expect(await readAttachmentFile(ctx, AUDIT_ID, id)).toBeNull();
  });
});
