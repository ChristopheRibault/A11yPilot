import { describe, expect, it } from 'vitest';
import { exportFileName } from './file-name.ts';

// Noms des fichiers exportés (spec 5.7, §3, règle 5).

const createdAt = '2026-12-10T23:30:00.000Z';
const nameOf = (name: string | null) =>
  exportFileName('grille-audit', { name, createdAt }, 'Europe/Paris');

describe('exportFileName', () => {
  it.each([
    ['Médiathèque des Tilleuls', 'grille-audit-mediatheque-des-tilleuls.ods'],
    ['  L’été à l’Œuvre : n° 2 ! ', 'grille-audit-l-ete-a-l-oeuvre-n-2.ods'],
    ['../../etc/passwd', 'grille-audit-etc-passwd.ods'],
    ['a"\r\nSet-Cookie: x', 'grille-audit-a-set-cookie-x.ods'],
  ])('%j → %s', (name, expected) => {
    expect(nameOf(name)).toBe(expected);
  });

  it.each([[null], ['   '], ['審査']])(
    'sans nom utilisable (%j) : date de création à Paris',
    (name) => {
      expect(nameOf(name)).toBe('grille-audit-2026-12-11.ods');
    },
  );

  it('nom très long : coupé à 60 caractères, sans tiret final', () => {
    const slug = nameOf(`${'a'.repeat(59)} suite`).slice('grille-audit-'.length, -'.ods'.length);
    expect(slug).toBe('a'.repeat(59));
  });

  it('rapport : extension .html', () => {
    expect(exportFileName('rapport-audit', { name: 'Essai', createdAt }, 'Europe/Paris')).toBe(
      'rapport-audit-essai.html',
    );
  });
});
