import type { ReactNode } from 'react';
import styles from './RowLink.module.css';

export interface RowLinkProps {
  href: string;
  /** Texte du lien, toujours entier dans la page ; seul son affichage est raccourci. */
  children: ReactNode;
}

/**
 * Lien d'une ligne de tableau (spec UI.5, §8), un seul par ligne : sa zone cliquable couvre toute la
 * ligne, par la feuille de style. Un vrai lien, et non un clic géré sur la ligne : il s'atteint au
 * clavier, s'annonce comme lien, s'ouvre dans un nouvel onglet et marche sans JavaScript.
 * Écran étroit : deux lignes au plus, texte entier au survol de la ligne et au focus du lien.
 */
export function RowLink({ href, children }: Readonly<RowLinkProps>) {
  return (
    <a href={href} className={styles['link']}>
      <span className={styles['text']}>{children}</span>
    </a>
  );
}
