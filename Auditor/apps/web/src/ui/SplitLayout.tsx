import type { ReactNode } from 'react';
import styles from './SplitLayout.module.css';

export interface SplitLayoutProps {
  /** Premier bloc (à gauche au large) : ce qu'on consulte. */
  start: ReactNode;
  /** Second bloc (à droite au large) : ce qu'on remplit. */
  end: ReactNode;
}

/**
 * Deux blocs côte à côte au-delà de 64rem, l'un sous l'autre sinon (spec UI.6, §3.2). L'ordre de
 * lecture et de tabulation est toujours celui du code.
 */
export function SplitLayout({ start, end }: Readonly<SplitLayoutProps>) {
  return (
    <div className={styles['split']}>
      <div className={styles['pane']}>{start}</div>
      <div className={styles['pane']}>{end}</div>
    </div>
  );
}
