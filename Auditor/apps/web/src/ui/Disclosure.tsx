import type { ReactNode } from 'react';
import styles from './Disclosure.module.css';

export interface DisclosureProps {
  id: string;
  /** Titre de niveau 3, dans le résumé. */
  title: ReactNode;
  /** Texte secondaire du résumé, visible replié ou non (décompte). */
  detail: ReactNode;
  open?: boolean;
  children: ReactNode;
}

/** Partie titrée repliable (spec UI.8, §3.5) ; toujours dépliée à l'impression. */
export function Disclosure({ id, title, detail, open = false, children }: DisclosureProps) {
  return (
    <details id={id} className={styles['disclosure']} open={open}>
      <summary className={styles['summary']}>
        <h3 className={styles['title']}>{title}</h3>{' '}
        <span className={styles['detail']}>{detail}</span>
      </summary>
      {children}
    </details>
  );
}
