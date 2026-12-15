import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';

// Archives ZIP (spec 5.7, §7) : lecture et écriture, sans dépendance (`node:zlib`).
// Format : en-tête et contenu de chaque entrée, répertoire central, puis enregistrement de fin.
// ZIP64, chiffrement et archives en plusieurs volumes ne sont pas pris en charge.

export interface ZipEntry {
  /** Chemin dans l'archive ; un dossier finit par « / ». */
  name: string;
  data: Uint8Array;
  /** `false` : enregistré tel quel (obligatoire pour `mimetype`, première entrée d'un fichier ODF). */
  compressed: boolean;
}

/** Archive illisible, abîmée ou d'une forme non prise en charge. */
export class ZipFormatError extends Error {
  override name = 'ZipFormatError';
}

const LOCAL_SIGNATURE = 0x04034b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const END_SIGNATURE = 0x06054b50;
const LOCAL_SIZE = 30;
const CENTRAL_SIZE = 46;
const END_SIZE = 22;
const MAX_COMMENT = 0xffff;

const STORED = 0;
const DEFLATED = 8;
const ENCRYPTED_FLAG = 0x1;
/** Noms en UTF-8. */
const UTF8_FLAG = 0x800;
const VERSION = 20;
/** 1er janvier 1980, minuit : l'archive ne dépend que de son contenu. */
const DOS_DATE = 0x21;

/** Position de l'enregistrement de fin, cherché depuis la fin (un commentaire peut le suivre). */
function findEnd(archive: Buffer): number {
  const first = Math.max(0, archive.length - END_SIZE - MAX_COMMENT);
  for (let at = archive.length - END_SIZE; at >= first; at--) {
    if (archive.readUInt32LE(at) === END_SIGNATURE) return at;
  }
  throw new ZipFormatError('Archive ZIP illisible : fin de l’archive introuvable.');
}

function contentOf(
  archive: Buffer,
  entry: { name: string; method: number; packedSize: number; size: number; offset: number },
): Buffer {
  const { name, method, packedSize, size, offset } = entry;
  if (archive.readUInt32LE(offset) !== LOCAL_SIGNATURE) {
    throw new ZipFormatError(`Archive ZIP abîmée : entrée « ${name} » introuvable.`);
  }
  const start =
    offset + LOCAL_SIZE + archive.readUInt16LE(offset + 26) + archive.readUInt16LE(offset + 28);
  const packed = archive.subarray(start, start + packedSize);
  if (method === STORED) return packed;
  if (method !== DEFLATED) {
    throw new ZipFormatError(`Compression non prise en charge (${method}) : « ${name} ».`);
  }
  // Taille annoncée : borne de la décompression (au moins 1, imposé par zlib).
  return inflateRawSync(packed, { maxOutputLength: Math.max(1, size) });
}

function readEntries(archive: Buffer): ZipEntry[] {
  const end = findEnd(archive);
  const count = archive.readUInt16LE(end + 10);
  let at = archive.readUInt32LE(end + 16);
  const entries: ZipEntry[] = [];
  for (let index = 0; index < count; index++) {
    if (archive.readUInt32LE(at) !== CENTRAL_SIGNATURE) {
      throw new ZipFormatError('Archive ZIP abîmée : répertoire illisible.');
    }
    const nameLength = archive.readUInt16LE(at + 28);
    const name = archive.toString('utf8', at + CENTRAL_SIZE, at + CENTRAL_SIZE + nameLength);
    if ((archive.readUInt16LE(at + 8) & ENCRYPTED_FLAG) !== 0) {
      throw new ZipFormatError(`Entrée chiffrée : « ${name} ».`);
    }
    const method = archive.readUInt16LE(at + 10);
    const size = archive.readUInt32LE(at + 24);
    const data = contentOf(archive, {
      name,
      method,
      packedSize: archive.readUInt32LE(at + 20),
      size,
      offset: archive.readUInt32LE(at + 42),
    });
    if (data.length !== size || crc32(data) !== archive.readUInt32LE(at + 16)) {
      throw new ZipFormatError(`Archive ZIP abîmée : contenu de « ${name} ».`);
    }
    entries.push({ name, data: new Uint8Array(data), compressed: method === DEFLATED });
    at += CENTRAL_SIZE + nameLength + archive.readUInt16LE(at + 30) + archive.readUInt16LE(at + 32);
  }
  return entries;
}

/** Entrées dans l'ordre de l'archive ; somme de contrôle vérifiée. */
export function readZip(archive: Uint8Array): ZipEntry[] {
  try {
    return readEntries(Buffer.from(archive.buffer, archive.byteOffset, archive.byteLength));
  } catch (error) {
    if (error instanceof ZipFormatError) throw error;
    // Position hors du fichier, ou flux compressé invalide.
    throw new ZipFormatError('Archive ZIP illisible.', { cause: error });
  }
}

export function writeZip(entries: readonly ZipEntry[]): Uint8Array<ArrayBuffer> {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const { name, data, compressed } of entries) {
    const nameBytes = Buffer.from(name, 'utf8');
    const packed = compressed ? deflateRawSync(data) : Buffer.from(data);
    // Champs communs aux deux en-têtes, de « version requise » à « longueur du champ supplémentaire ».
    const common = Buffer.alloc(26);
    common.writeUInt16LE(VERSION, 0);
    common.writeUInt16LE(UTF8_FLAG, 2);
    common.writeUInt16LE(compressed ? DEFLATED : STORED, 4);
    common.writeUInt16LE(DOS_DATE, 8);
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(nameBytes.length, 22);

    const localHeader = Buffer.alloc(LOCAL_SIZE);
    localHeader.writeUInt32LE(LOCAL_SIGNATURE, 0);
    common.copy(localHeader, 4);
    local.push(localHeader, nameBytes, packed);

    const centralHeader = Buffer.alloc(CENTRAL_SIZE);
    centralHeader.writeUInt32LE(CENTRAL_SIGNATURE, 0);
    centralHeader.writeUInt16LE(VERSION, 4);
    common.copy(centralHeader, 6);
    centralHeader.writeUInt32LE(offset, 42);
    central.push(centralHeader, nameBytes);
    offset += LOCAL_SIZE + nameBytes.length + packed.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(END_SIZE);
  end.writeUInt32LE(END_SIGNATURE, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...local, directory, end]));
}
