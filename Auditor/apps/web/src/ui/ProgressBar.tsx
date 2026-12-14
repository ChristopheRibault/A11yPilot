import styles from './ProgressBar.module.css';

export interface ProgressBarProps {
  value: number;
  max: number;
}

/** Part remplie, en pour cent, bornée entre 0 et 100 (une décimale). */
function percent(value: number, max: number): number {
  if (max <= 0) return 0;
  const ratio = Math.min(Math.max(value / max, 0), 1);
  return Math.round(ratio * 1000) / 10;
}

/**
 * Barre de progression **décorative** (spec UI.1, §5.2) : masquée aux technologies d'assistance,
 * le texte voisin porte l'information.
 */
export function ProgressBar({ value, max }: ProgressBarProps) {
  return (
    <span className={styles['bar']} aria-hidden="true">
      <span className={styles['fill']} style={{ width: `${percent(value, max)}%` }} />
    </span>
  );
}
