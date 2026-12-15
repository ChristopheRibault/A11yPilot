import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Jetons de couleur de `tokens.css` : `--color-…: #rrggbb;`. */
const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
const declarations = [...css.matchAll(/(--color-[a-z0-9-]+)\s*:\s*([^;]+);/g)].map(
  ([, name, value]) => [name ?? '', (value ?? '').trim()] as const,
);
const colors = new Map(declarations);

/** Tons (spec UI.0, §5.1) : étiquettes, encadrés, messages ; anciennes paires des statuts proposés. */
const TONES = ['danger', 'warning', 'success', 'neutral', 'pending', 'info'];
/** Fonds sur lesquels l'anneau de focus doit rester visible. */
const FOCUS_BACKGROUNDS = ['--color-bg', '--color-header-bg', '--color-surface', '--color-accent'];

/** Paires exigées (spec 5.1, §6.4 ; UI.0, §5.1) : [premier plan, fond, contraste minimal]. */
const PAIRS: readonly (readonly [string, string, number])[] = [
  ['--color-text', '--color-bg', 4.5],
  ['--color-text-muted', '--color-bg', 4.5],
  ['--color-link', '--color-bg', 4.5],
  ['--color-header-text', '--color-header-bg', 4.5],
  ['--color-text', '--color-surface', 4.5],
  ['--color-text-muted', '--color-surface', 4.5],
  ['--color-link', '--color-surface', 4.5],
  ['--color-accent-text', '--color-accent', 4.5],
  ['--color-accent-text', '--color-accent-hover', 4.5],
  ['--color-accent', '--color-bg', 3],
  ['--color-accent-text', '--color-danger-strong', 4.5],
  ['--color-accent-text', '--color-danger-strong-hover', 4.5],
  ['--color-danger-strong', '--color-bg', 4.5],
  ...TONES.flatMap((tone) => [
    [`--color-${tone}-text`, `--color-${tone}-bg`, 4.5] as const,
    // Étiquette en contour : texte et bordure du ton sur fond blanc.
    [`--color-${tone}-text`, '--color-bg', 4.5] as const,
    ['--color-focus', `--color-${tone}-bg`, 3] as const,
  ]),
  ['--color-link', '--color-info-bg', 4.5],
  // Spec UI.2 : liens du récapitulatif d'erreurs, sur le fond d'erreur.
  ['--color-link', '--color-danger-bg', 4.5],
  // Spec UI.4 : carte d'avertissement (page non auditable), texte courant et secondaire.
  ['--color-text', '--color-warning-bg', 4.5],
  ['--color-text-muted', '--color-warning-bg', 4.5],
  ...FOCUS_BACKGROUNDS.map((bg) => ['--color-focus', bg, 3] as const),
  ['--color-border', '--color-bg', 3],
  ['--color-border', '--color-surface', 3],
  // Séparations décoratives (cartes, lignes de tableau) : visibles sans exigence de contraste.
  ['--color-border-subtle', '--color-bg', 1.3],
];

/** Luminance relative (WCAG 2). */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('jetons de couleur (spec 5.1, §6.4 ; UI.0, §5.1)', () => {
  it('le calcul de contraste suit WCAG (témoins)', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#767676', '#ffffff')).toBeGreaterThan(4.5);
    expect(contrast('#777777', '#ffffff')).toBeLessThan(4.5);
  });

  it('couleurs en #rrggbb, déclarées une seule fois', () => {
    expect(declarations.length).toBeGreaterThan(0);
    for (const [name, value] of declarations) expect(value, name).toMatch(/^#[0-9a-f]{6}$/);
    expect(colors.size).toBe(declarations.length);
  });

  it.each(PAIRS)('%s sur %s : au moins %d:1', (fg, bg, min) => {
    const front = colors.get(fg);
    const back = colors.get(bg);
    expect(front, `${fg} absent`).toBeDefined();
    expect(back, `${bg} absent`).toBeDefined();
    expect(contrast(front ?? '', back ?? '')).toBeGreaterThanOrEqual(min);
  });

  it('chaque couleur déclarée appartient à une paire vérifiée', () => {
    const paired = new Set(PAIRS.flatMap(([fg, bg]) => [fg, bg]));
    expect([...colors.keys()].filter((name) => !paired.has(name))).toEqual([]);
  });

  it('accent : bleu nuit (gardé) ; en-tête blanc, aux couleurs du logo (spec UI.0, §9)', () => {
    expect(colors.get('--color-accent')).toBe('#1b2a4a');
    expect(colors.get('--color-header-bg')).toBe('#ffffff');
    expect(colors.get('--color-header-text')).toBe(colors.get('--color-link'));
  });

  it('plus de jetons par statut proposé : les tons les remplacent', () => {
    expect([...colors.keys()].filter((name) => name.startsWith('--color-status-'))).toEqual([]);
  });

  it('couches dans l’ordre reset, tokens, base, components', () => {
    expect(css).toMatch(/@layer reset, tokens, base, components;/);
  });
});
