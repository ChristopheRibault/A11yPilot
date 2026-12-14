import type { ReactNode } from 'react';
import styles from './SecondaryLine.module.css';

/** Ligne de texte secondaire, sous un nom ou une valeur (spec UI.1, §5.2). */
export function SecondaryLine({ children }: Readonly<{ children: ReactNode }>) {
  return <span className={styles['line']}>{children}</span>;
}
