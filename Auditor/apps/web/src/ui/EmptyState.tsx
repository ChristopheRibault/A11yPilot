import type { ReactNode } from 'react';
import styles from './EmptyState.module.css';

export interface EmptyStateProps {
  /** Titre de niveau 2 ; absent quand le titre de l'écran dit déjà tout (spec UI.9, §3.1). */
  title?: string;
  /** `neutral` (par défaut), `warning` (configuration à faire), `error` (base illisible). */
  tone?: 'neutral' | 'warning' | 'error';
  /** Un ou plusieurs boutons affichés sous l'explication (spec UI.1, §5.2). */
  action?: ReactNode;
  children: ReactNode;
}

/** État vide ou explicatif : titre de niveau 2, explication, actions éventuelles. */
export function EmptyState({ title, tone = 'neutral', action, children }: EmptyStateProps) {
  const content = (
    <>
      {children}
      {action !== undefined && <p className={styles['action']}>{action}</p>}
    </>
  );
  if (title === undefined) {
    return (
      <div className={styles['empty']} data-tone={tone}>
        {content}
      </div>
    );
  }
  return (
    <section className={styles['empty']} data-tone={tone} aria-labelledby="etat-titre">
      <h2 id="etat-titre">{title}</h2>
      {content}
    </section>
  );
}
