import type { ReactNode } from 'react';
import styles from './Card.module.css';

export interface CardProps {
  children: ReactNode;
  /** Élément rendu : bloc (par défaut), élément de liste (dans `CardGrid as="ul"`) ou section titrée. */
  as?: 'div' | 'li' | 'section';
  /** Section : identifiant de son titre (`aria-labelledby`), qui en fait une région nommée. */
  labelledBy?: string;
  /** `warning` : carte à signaler (page non auditable) ; le texte dit pourquoi (spec UI.4, §5.2). */
  tone?: 'warning';
}

/** Carte : regroupe une section (spec UI.0, §5.3 ; UI.4, §5.2). À utiliser avec retenue. */
export function Card({ children, as: Element = 'div', labelledBy, tone }: CardProps) {
  return (
    <Element
      className={styles['card']}
      {...(labelledBy === undefined ? {} : { 'aria-labelledby': labelledBy })}
      {...(tone === undefined ? {} : { 'data-tone': tone })}
    >
      {children}
    </Element>
  );
}
