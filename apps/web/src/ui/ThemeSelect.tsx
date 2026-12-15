'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { isTheme, storedTheme, storeTheme, THEMES, type Theme } from './theme.ts';
import styles from './ThemeSelect.module.css';

const ID = 'theme';

const current = (): Theme => {
  const value = document.documentElement.dataset['theme'];
  return isTheme(value) ? value : 'system';
};

/** Prévient quand `data-theme` change. */
const subscribe = (onChange: () => void): (() => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
};

const apply = (theme: Theme): void => {
  document.documentElement.dataset['theme'] = theme;
};

/** Réglage du thème (spec UI.11, §3) : immédiat, gardé dans le navigateur ; masqué sans JavaScript. */
export function ThemeSelect() {
  const theme = useSyncExternalStore(subscribe, current, () => 'system' as const);

  // Écran dessiné par le navigateur seul (404, erreur) : Next n'y exécute pas le script de tête.
  useEffect(() => {
    if (document.documentElement.dataset['theme'] === undefined) apply(storedTheme());
  }, []);

  return (
    <div className={styles['theme']}>
      <label htmlFor={ID}>Thème</label>
      <select
        id={ID}
        value={theme}
        onChange={(event) => {
          const { value } = event.target;
          if (!isTheme(value)) return;
          storeTheme(value);
          apply(value);
        }}
      >
        {THEMES.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}
