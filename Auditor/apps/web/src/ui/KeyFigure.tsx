import type { ReactNode } from 'react';
import styles from './KeyFigure.module.css';

/** Chiffre clé en grand (taux de conformité, spec UI.4, §5.2) ; le texte voisin l'explique. */
export function KeyFigure({ children }: Readonly<{ children: ReactNode }>) {
  return <p className={styles['figure']}>{children}</p>;
}
