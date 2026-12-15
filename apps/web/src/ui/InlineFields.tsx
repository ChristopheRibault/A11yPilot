import type { ReactNode } from 'react';
import styles from './InlineFields.module.css';

/**
 * Champs et bouton sur une ligne (filtres, spec UI.5, §5.2), alignés en bas ; ils passent les uns
 * sous les autres quand la place manque.
 */
export function InlineFields({ children }: Readonly<{ children: ReactNode }>) {
  return <div className={styles['row']}>{children}</div>;
}
