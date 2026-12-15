import type { ReactNode } from 'react';
import styles from './SeparatedList.module.css';

/** Liste numérotée aux éléments séparés par un trait (constats d'une règle, spec UI.7, §3.3). */
export function SeparatedList({ children }: Readonly<{ children: ReactNode }>) {
  return <ol className={styles['list']}>{children}</ol>;
}
