import type { ReactNode } from 'react';
import styles from './PageHeader.module.css';

export interface PageHeaderProps {
  title: ReactNode;
  /** Boutons sur la ligne du titre ; ils passent dessous quand la place manque. */
  actions?: ReactNode;
  /** Contenu sous le titre (phrase de résumé). */
  children?: ReactNode;
}

/** En-tête d'écran (spec UI.1, §5.2) : titre de niveau 1, actions, puis résumé. */
export function PageHeader({ title, actions, children }: PageHeaderProps) {
  return (
    <div className={styles['header']}>
      <div className={styles['bar']}>
        <h1 className={styles['title']}>{title}</h1>
        {actions !== undefined && <div className={styles['actions']}>{actions}</div>}
      </div>
      {children}
    </div>
  );
}
