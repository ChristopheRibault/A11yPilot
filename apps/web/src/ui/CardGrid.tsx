import type { ReactNode } from 'react';
import styles from './CardGrid.module.css';

export interface CardGridProps {
  children: ReactNode;
  /** `ul` : liste de cartes (`Card as="li"`) ; `div` par défaut. */
  as?: 'div' | 'ul';
  /** `row` (par défaut) : cartes côte à côte, une colonne sur écran étroit ; `stack` : l'une sous l'autre. */
  layout?: 'row' | 'stack';
}

/** Disposition de cartes (spec UI.4, §5.2) : rangée de synthèse ou liste de pages. */
export function CardGrid({ children, as: Element = 'div', layout = 'row' }: CardGridProps) {
  return (
    <Element className={styles['grid']} data-layout={layout}>
      {children}
    </Element>
  );
}
