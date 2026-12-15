// Thème choisi (spec UI.11, §3) : gardé dans le navigateur, posé sur `html` (`data-theme`), que lisent
// `tokens.css` et l'en-tête.

export const THEMES = [
  { value: 'system', label: 'Système' },
  { value: 'light', label: 'Clair' },
  { value: 'dark', label: 'Sombre' },
] as const;

export type Theme = (typeof THEMES)[number]['value'];

const STORAGE_KEY = 'a11ypilot-theme';

/**
 * Script en tête de page : applique le thème gardé avant le premier affichage (pas d'éclair blanc).
 * Stockage refusé ou valeur inconnue : thème du système. Sans JavaScript, `data-theme` est absent et
 * l'en-tête masque le réglage.
 */
export const THEME_SCRIPT = `(function () {
  var theme;
  try { theme = localStorage.getItem('${STORAGE_KEY}'); } catch (error) {}
  document.documentElement.dataset.theme = theme === 'light' || theme === 'dark' ? theme : 'system';
})();`;

export const isTheme = (value: unknown): value is Theme =>
  THEMES.some((theme) => theme.value === value);

/** Thème gardé ; `system` s'il n'y en a pas, s'il est inconnu ou si le stockage est refusé. */
export function storedTheme(): Theme {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return isTheme(value) ? value : 'system';
  } catch {
    return 'system';
  }
}

/** Garde le thème ; sans effet si le stockage est refusé (le choix vaut alors pour l'écran en cours). */
export function storeTheme(theme: Theme): void {
  try {
    if (theme === 'system') localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Stockage refusé par le navigateur.
  }
}
