'use client';

import { useEffect } from 'react';
import { applyTheme, currentTheme, storedTheme, storeTheme } from './theme.ts';
import styles from './ThemeSwitch.module.css';

const toggle = (): void => {
  const theme = currentTheme() === 'dark' ? 'light' : 'dark';
  storeTheme(theme);
  applyTheme(theme);
};

/**
 * Interrupteur du thème (spec UI.11, §13) : soleil à gauche, lune à droite. Position, décor et texte
 * sont choisis par la feuille de style, d'après le thème affiché ; masqué sans JavaScript.
 */
export function ThemeSwitch() {
  // Écran dessiné par le navigateur seul (404, erreur) : Next n'y exécute pas le script de tête.
  useEffect(() => {
    if (document.documentElement.dataset['theme'] === undefined) applyTheme(storedTheme());
  }, []);

  return (
    <button type="button" data-variant="switch" className={styles['switch']} onClick={toggle}>
      <svg aria-hidden="true" viewBox="0 0 64 32" width={64} height={32}>
        <rect width={64} height={32} className={styles['track']} />
        <g className={`${styles['day']} ${styles['detail']}`}>
          <path d="M29 11a2.5 2.5 0 0 1 .5-4.9 4 4 0 0 1 7.4-.6A2.8 2.8 0 0 1 38.5 11z" />
          <path d="M34 26a3.3 3.3 0 0 1 .6-6.5 5.2 5.2 0 0 1 9.7-.8A3.7 3.7 0 0 1 46 26z" />
          <path d="M49 15.5a2.2 2.2 0 0 1 .4-4.3 3.5 3.5 0 0 1 6.5-.5 2.5 2.5 0 0 1 1.1 4.8z" />
        </g>
        <g className={`${styles['night']} ${styles['detail']}`}>
          <ellipse cx={9} cy={33} rx={18} ry={13} opacity={0.25} />
          <circle cx={9} cy={9} r={0.9} />
          <circle cx={17} cy={14} r={0.7} />
          <circle cx={21} cy={6} r={0.7} />
          <circle cx={29} cy={11} r={0.9} />
          <circle cx={31} cy={22} r={0.7} />
          <circle cx={36} cy={5} r={0.7} />
        </g>
        <g data-thumb="" className={styles['thumb']}>
          <circle cx={16} cy={16} r={12} />
          <g className={`${styles['night']} ${styles['crater']}`}>
            <circle cx={12} cy={12} r={2.6} />
            <circle cx={20} cy={11} r={1.6} />
            <circle cx={19} cy={19} r={3} />
            <circle cx={11} cy={20} r={1.6} />
          </g>
        </g>
      </svg>
      <span className={`${styles['text']} ${styles['day']}`}>
        Mode clair <span className="visually-hidden">(passer en mode sombre)</span>
      </span>
      <span className={`${styles['text']} ${styles['night']}`}>
        Mode sombre <span className="visually-hidden">(passer en mode clair)</span>
      </span>
    </button>
  );
}
