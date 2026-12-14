import type { ReactNode } from 'react';
import styles from './Card.module.css';

/** Carte : regroupe une section (spec UI.0, §5.3). À utiliser avec retenue. */
export function Card({ children }: { children: ReactNode }) {
  return <div className={styles['card']}>{children}</div>;
}
