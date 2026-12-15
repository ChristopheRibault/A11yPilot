import type { ReactNode } from 'react';
import styles from './Tag.module.css';

export type TagTone = 'danger' | 'warning' | 'success' | 'neutral' | 'pending' | 'info';

export interface TagProps {
  tone: TagTone;
  /** `solid` (décision, par défaut) ou `outline` (proposition de l'outil). */
  fill?: 'solid' | 'outline';
  children: ReactNode;
}

/** Étiquette (spec UI.0, §5.3) : le libellé porte l'information, la couleur l'accompagne. */
export function Tag({ tone, fill = 'solid', children }: TagProps) {
  return (
    <span className={styles['tag']} data-tone={tone} data-fill={fill}>
      {children}
    </span>
  );
}
