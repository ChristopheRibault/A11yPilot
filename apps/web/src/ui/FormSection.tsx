import type { ReactNode } from 'react';
import styles from './FormSection.module.css';

export interface FormSectionProps {
  /** Préfixe des identifiants : le titre a pour identifiant `<id>-titre`. */
  id: string;
  title: string;
  /** Explication sous le titre. */
  description?: ReactNode;
  children: ReactNode;
}

/** Section titrée d'un formulaire (spec UI.2, §5.2) : titre de niveau 2, explication, champs. */
export function FormSection({ id, title, description, children }: FormSectionProps) {
  return (
    <section className={styles['section']} aria-labelledby={`${id}-titre`}>
      <h2 id={`${id}-titre`}>{title}</h2>
      {description !== undefined && <div className={styles['description']}>{description}</div>}
      {children}
    </section>
  );
}
