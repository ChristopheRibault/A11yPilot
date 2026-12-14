import type { ReactNode } from 'react';
import styles from './EmptyState.module.css';

export interface EmptyStateProps {
  title: string;
  /** `neutral` (par défaut), `warning` (configuration à faire), `error` (base illisible). */
  tone?: 'neutral' | 'warning' | 'error';
  /** Bouton affiché sous l'explication (spec UI.1, §5.2). */
  action?: ReactNode;
  children: ReactNode;
}

/** État vide ou explicatif : titre de niveau 2, explication, action éventuelle. */
export function EmptyState({ title, tone = 'neutral', action, children }: EmptyStateProps) {
  return (
    <section className={styles['empty']} data-tone={tone} aria-labelledby="etat-titre">
      <h2 id="etat-titre">{title}</h2>
      {children}
      {action !== undefined && <p className={styles['action']}>{action}</p>}
    </section>
  );
}
