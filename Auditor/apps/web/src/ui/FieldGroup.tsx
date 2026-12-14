import type { ReactNode } from 'react';
import styles from './FieldGroup.module.css';

export interface FieldGroupProps {
  legend: ReactNode;
  /** Champs sur une ligne au-delà de 48rem, le premier plus large ; empilés en dessous. */
  row?: boolean;
  /** Boutons en tête de la carte, à droite de la légende (spec UI.2, §9.1). */
  actions?: ReactNode;
  children: ReactNode;
}

/** Groupe de champs en carte légère (spec UI.2, §5.2) : `fieldset` et sa légende. */
export function FieldGroup({ legend, row = false, actions, children }: FieldGroupProps) {
  return (
    <fieldset className={styles['group']} {...(row ? { 'data-layout': 'row' } : {})}>
      <legend className={styles['legend']}>{legend}</legend>
      {actions !== undefined && <div className={styles['actions']}>{actions}</div>}
      <div className={styles['fields']}>{children}</div>
    </fieldset>
  );
}
