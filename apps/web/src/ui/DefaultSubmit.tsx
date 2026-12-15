import styles from './DefaultSubmit.module.css';

/**
 * Bouton d'envoi par défaut d'un formulaire (touche Entrée dans un champ, spec 5.3, §13.3) : le
 * navigateur prend le premier bouton d'envoi du formulaire. Placé en tête, il évite qu'Entrée
 * déclenche un bouton secondaire (« Reprendre la proposition », « Ajouter… »). Invisible, hors de la
 * tabulation et des technologies d'assistance : le vrai bouton reste visible plus bas.
 */
export function DefaultSubmit({ name, value }: Readonly<{ name: string; value: string }>) {
  return (
    <button
      type="submit"
      name={name}
      value={value}
      className={styles['defaultSubmit']}
      tabIndex={-1}
      aria-hidden="true"
    >
      Envoyer
    </button>
  );
}
