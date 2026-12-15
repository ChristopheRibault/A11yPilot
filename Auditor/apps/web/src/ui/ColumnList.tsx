import type { ReactNode } from 'react';
import styles from './ColumnList.module.css';

/** Liste sans puces répartie en colonnes (sommaire des thématiques, spec UI.5, §5.2). */
export function ColumnList({ children }: Readonly<{ children: ReactNode }>) {
  return <ul className={styles['list']}>{children}</ul>;
}
