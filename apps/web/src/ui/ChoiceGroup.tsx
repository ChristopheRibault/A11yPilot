import type { ReactNode } from 'react';
import styles from './ChoiceGroup.module.css';

export interface ChoiceGroupProps {
  legend: ReactNode;
  /** Un bloc `.field` par choix (bouton radio et étiquette), puis le message d'erreur éventuel. */
  children: ReactNode;
}

/**
 * Choix courts sur une ligne (spec UI.6, §3.4), qui passent à la ligne quand la place manque ;
 * étiquettes hautes de 44 px, faciles à viser.
 */
export function ChoiceGroup({ legend, children }: Readonly<ChoiceGroupProps>) {
  return (
    <fieldset className={styles['group']}>
      <legend className={styles['legend']}>{legend}</legend>
      <div className={styles['choices']}>{children}</div>
    </fieldset>
  );
}
