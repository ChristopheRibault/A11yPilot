import type { ReactNode } from 'react';
import styles from './ErrorSummary.module.css';

export interface ErrorSummaryProps {
  /** Identifiant de la section ; le titre a pour identifiant `<id>-titre`. */
  id: string;
  title: string;
  /** Une erreur par lien, vers le champ concerné. */
  items: readonly { href: string; label: string }[];
  /** Contenu ajouté en fin de section (outil de focus côté client). */
  children?: ReactNode;
}

/**
 * Récapitulatif des erreurs d'un formulaire (spec UI.2, §5.2) : encadré d'erreur, titre de niveau 2,
 * liens vers les champs. Il reçoit le focus au chargement (`autofocus`, page rechargée après
 * chaque envoi).
 */
export function ErrorSummary({ id, title, items, children }: ErrorSummaryProps) {
  return (
    <section
      id={id}
      className={styles['summary']}
      aria-labelledby={`${id}-titre`}
      tabIndex={-1}
      // Focus voulu : modèle du récapitulatif d'erreurs (focus sur le récapitulatif après l'envoi).
      // eslint-disable-next-line jsx-a11y/no-autofocus
      autoFocus
    >
      <h2 id={`${id}-titre`} className={styles['title']}>
        {title}
      </h2>
      <ul>
        {items.map((item) => (
          <li key={item.href}>
            <a href={item.href}>{item.label}</a>
          </li>
        ))}
      </ul>
      {children}
    </section>
  );
}
