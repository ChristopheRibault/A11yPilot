import type { ReactNode } from 'react';
import styles from './FormActions.module.css';

/** Actions en bas d'un formulaire (spec UI.2, §5.2) : bouton principal d'abord, puis les autres. */
export function FormActions({ children }: Readonly<{ children: ReactNode }>) {
  return <div className={styles['actions']}>{children}</div>;
}
