// Thème choisi (spec UI.11, §3 et §13) : gardé dans le navigateur, posé sur `html` (`data-theme`), que
// lisent `tokens.css`, l'en-tête et l'interrupteur.

/** `system` : l'utilisateur n'a pas touché à l'interrupteur, l'application suit le système. */
export type Theme = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'allytandem-theme';

/**
 * Script en tête de page : applique le thème gardé avant le premier affichage (pas d'éclair blanc).
 * Stockage refusé ou valeur inconnue : thème du système. Sans JavaScript, `data-theme` est absent et
 * l'interrupteur est masqué.
 */
export const THEME_SCRIPT = `(function () {
  var theme;
  try { theme = localStorage.getItem('${STORAGE_KEY}'); } catch (error) {}
  document.documentElement.dataset.theme = theme === 'light' || theme === 'dark' ? theme : 'system';
})();`;

/** Thème gardé ; `system` s'il n'y en a pas, s'il est inconnu ou si le stockage est refusé. */
export function storedTheme(): Theme {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

/** Garde le choix ; sans effet si le stockage est refusé (il vaut alors pour l'écran en cours). */
export function storeTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Stockage refusé par le navigateur.
  }
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset['theme'] = theme;
}

/** Thème affiché : le choix de l'utilisateur, sinon celui du système. */
export function currentTheme(): 'light' | 'dark' {
  const theme = document.documentElement.dataset['theme'];
  if (theme === 'light' || theme === 'dark') return theme;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
