import type { ButtonHTMLAttributes } from 'react';
import styles from './IconButton.module.css';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** Icône affichée, masquée aux technologies d'assistance. */
  icon: string;
  /** Libellé complet (« Retirer la page 2 »), en texte masqué : c'est le nom du bouton. */
  label: string;
}

/** Bouton à icône (spec UI.2, §9.1) : carré de 44 px, libellé lu mais non affiché. */
export function IconButton({ icon, label, className, ...props }: IconButtonProps) {
  return (
    <button
      {...props}
      className={[styles['button'], className].filter(Boolean).join(' ')}
      data-variant="icon"
    >
      <span aria-hidden="true">{icon}</span> <span className={styles['label']}>{label}</span>
    </button>
  );
}
