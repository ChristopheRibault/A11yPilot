import type { ReactNode } from 'react';
import styles from './Notice.module.css';

export type NoticeVariant = 'info' | 'success' | 'warning' | 'error';

/**
 * Encadré (spec UI.0, §5.3) : information, succès, avertissement ou erreur. Le texte annonce toujours
 * le type (« Action impossible : … ») : la couleur ne fait que l'accompagner.
 */
export function Notice({
  children,
  variant = 'info',
}: {
  children: ReactNode;
  variant?: NoticeVariant;
}) {
  return (
    <div className={styles['notice']} data-variant={variant}>
      {children}
    </div>
  );
}
