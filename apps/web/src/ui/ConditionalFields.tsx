import type { ReactNode } from 'react';
import styles from './ConditionalFields.module.css';

export interface ConditionalFieldsProps {
  /** Affichés quel que soit le choix : champs déjà remplis, ou en erreur. */
  open?: boolean;
  children: ReactNode;
}

/**
 * Champs d'un formulaire affichés seulement quand un choix marqué `data-reveals` y est coché
 * (spec UI.6, §3.4). Par la feuille de style : immédiat, sans JavaScript. Masqués, ils restent dans
 * le formulaire et leur contenu est envoyé.
 */
export function ConditionalFields({ open = false, children }: Readonly<ConditionalFieldsProps>) {
  return (
    <div className={styles['fields']} {...(open ? { 'data-open': '' } : {})}>
      {children}
    </div>
  );
}
