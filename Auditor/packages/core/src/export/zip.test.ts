import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ZipFormatError, readZip, writeZip, type ZipEntry } from './zip.ts';

// Archives ZIP (spec 5.7, §7 et §8). Le modèle officiel, produit par LibreOffice, sert de référence.

const OFFICIAL = new Uint8Array(
  readFileSync(fileURLToPath(new URL('./data/rgaa-4.1.2/grille.ods', import.meta.url))),
);
const text = (value: string) => new TextEncoder().encode(value);
const sha256 = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');

describe('readZip', () => {
  it('modèle officiel : 17 entrées dans l’ordre, `mimetype` non compressé, contenu exact', () => {
    const entries = readZip(OFFICIAL);
    expect(entries).toHaveLength(17);
    expect(entries[0]).toEqual({
      name: 'mimetype',
      data: text('application/vnd.oasis.opendocument.spreadsheet'),
      compressed: false,
    });
    const content = entries.find((entry) => entry.name === 'content.xml');
    expect(content?.compressed).toBe(true);
    expect(content?.data).toHaveLength(3_542_159);
    expect(entries.map((entry) => entry.name)).toContain('Configurations2/images/Bitmaps/');
  });

  it('contenu abîmé : somme de contrôle fausse, refusé', () => {
    const archive = writeZip([{ name: 'a.txt', data: text('bonjour'), compressed: false }]);
    const at = Buffer.from(archive).indexOf('bonjour');
    archive[at] = 0x42;
    expect(() => readZip(archive)).toThrow(ZipFormatError);
  });

  it.each([
    ['fichier vide', new Uint8Array()],
    ['pas une archive', text('pas une archive, juste un texte assez long pour essayer')],
    ['archive tronquée', OFFICIAL.slice(0, 100_000)],
  ])('%s : ZipFormatError', (_, data) => {
    expect(() => readZip(data)).toThrow(ZipFormatError);
  });
});

describe('writeZip', () => {
  it('modèle officiel relu puis réécrit : mêmes entrées, même ordre, mêmes contenus', () => {
    const summary = (entries: ZipEntry[]) =>
      entries.map(({ name, data, compressed }) => [name, sha256(data), compressed]);
    const entries = readZip(OFFICIAL);
    const archive = writeZip(entries);
    expect(summary(readZip(archive))).toEqual(summary(entries));
    // Réellement compressé : l'original pèse 197 Ko, le contenu 3,6 Mo.
    expect(archive.length).toBeLessThan(300_000);
  });

  it('`mimetype` en clair au début du fichier : reconnu comme ODF sans décompresser', () => {
    const archive = Buffer.from(writeZip(readZip(OFFICIAL)));
    expect(archive.subarray(0, 4).toString('latin1')).toBe('PK\u0003\u0004');
    expect(archive.subarray(30, 84).toString('latin1')).toBe(
      'mimetypeapplication/vnd.oasis.opendocument.spreadsheet',
    );
  });

  it('noms accentués et entrée vide gardés', () => {
    const entries: ZipEntry[] = [
      { name: 'Synthèse/été.txt', data: text('« crème »'), compressed: true },
      { name: 'vide/', data: new Uint8Array(), compressed: false },
    ];
    expect(readZip(writeZip(entries))).toEqual(entries);
  });

  it('même contenu, même archive : pas d’heure d’écriture', () => {
    const entries: ZipEntry[] = [{ name: 'a.txt', data: text('a'), compressed: true }];
    expect(writeZip(entries)).toEqual(writeZip(entries));
  });
});
