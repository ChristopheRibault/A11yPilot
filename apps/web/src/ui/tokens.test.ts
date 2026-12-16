import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Jetons de couleur de `tokens.css` : `--color-…: light-dark(#clair, #sombre);` (spec UI.11, §4). */
const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
const declarations = [...css.matchAll(/(--color-[a-z0-9-]+)\s*:\s*([^;]+);/g)].map(
  ([, name, value]) => [name ?? '', (value ?? '').trim()] as const,
);
const MODES = ['clair', 'sombre'] as const;
type Mode = (typeof MODES)[number];
/** Valeurs d'un mode, par jeton ; un jeton mal écrit n'a pas de valeur. */
const valuesOf = (mode: Mode) =>
  new Map(
    declarations.flatMap(([name, value]) => {
      const both = /^light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\)$/.exec(value);
      const color = both?.[mode === 'clair' ? 1 : 2];
      return color === undefined ? [] : [[name, color] as const];
    }),
  );
const colors = { clair: valuesOf('clair'), sombre: valuesOf('sombre') };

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
  // Spec UI.11, §13.2 : dessin de l'interrupteur du thème ; le contour de la piste est `--color-border`.
  ['--color-switch-thumb', '--color-switch-track', 3],
  ['--color-switch-detail', '--color-switch-track', 3],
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

  it('deux valeurs #rrggbb par couleur, déclarée une seule fois', () => {
    expect(declarations.length).toBeGreaterThan(0);
    for (const [name, value] of declarations)
      expect(value, name).toMatch(/^light-dark\(#[0-9a-f]{6}, #[0-9a-f]{6}\)$/);
    for (const mode of MODES) expect(colors[mode].size, mode).toBe(declarations.length);
  });

  // Spec UI.11, §4.4 : en sombre, l'anneau de focus et l'accent sont clairs tous les deux ; l'anneau
  // est détaché du bouton, entouré par le fond de la page.
  const checks = MODES.flatMap((mode) =>
    PAIRS.filter(
      ([fg, bg]) => mode === 'clair' || fg !== '--color-focus' || bg !== '--color-accent',
    ).map(([fg, bg, min]) => [mode, fg, bg, min] as const),
  );

  it.each(checks)('%s : %s sur %s, au moins %d:1', (mode, fg, bg, min) => {
    const front = colors[mode].get(fg);
    const back = colors[mode].get(bg);
    expect(front, `${fg} absent`).toBeDefined();
    expect(back, `${bg} absent`).toBeDefined();
    expect(contrast(front ?? '', back ?? '')).toBeGreaterThanOrEqual(min);
  });

  it('chaque couleur déclarée appartient à une paire vérifiée', () => {
    const paired = new Set(PAIRS.flatMap(([fg, bg]) => [fg, bg]));
    expect(declarations.map(([name]) => name).filter((name) => !paired.has(name))).toEqual([]);
  });

  it('accent : bleu nuit (gardé) ; en-tête blanc, aux couleurs du logo (spec UI.0, §9)', () => {
    expect(colors.clair.get('--color-accent')).toBe('#1b2a4a');
    expect(colors.clair.get('--color-header-bg')).toBe('#ffffff');
    for (const mode of MODES)
      expect(colors[mode].get('--color-header-text')).toBe(colors[mode].get('--color-link'));
  });

  it('anneau de focus détaché de l’élément d’au moins 2 px (spec UI.11, §4.4)', () => {
    const offset = /--focus-offset:\s*(\d+)px;/.exec(css)?.[1];
    expect(Number(offset)).toBeGreaterThanOrEqual(2);
  });

  it('apparence : système par défaut, choix de l’utilisateur, impression toujours claire', () => {
    const rules = css.replace(/\s+/g, ' ');
    expect(rules).toContain('color-scheme: light dark;');
    expect(rules).toMatch(/:root\[data-theme='light'\] ?\{ ?color-scheme: light;/);
    expect(rules).toMatch(/:root\[data-theme='dark'\] ?\{ ?color-scheme: dark;/);
    expect(rules).toMatch(/@media print \{[^}]*color-scheme: light;/);
  });

  it('plus de jetons par statut proposé : les tons les remplacent', () => {
    expect(
      declarations.map(([name]) => name).filter((name) => name.startsWith('--color-status-')),
    ).toEqual([]);
  });

  it('couches dans l’ordre reset, tokens, base, components', () => {
    expect(css).toMatch(/@layer reset, tokens, base, components;/);
  });
});
