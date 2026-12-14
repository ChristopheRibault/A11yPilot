import type { FieldError } from '../../../server/services/index.ts';
import { FocusOnMount } from './FocusOnMount.tsx';

// Éléments communs des formulaires (spec 5.2, §6.1 ; 5.3, §6.3) : récapitulatif d'erreurs, champs.

const SUMMARY_ID = 'erreurs';

/** Erreur d'un champ et attributs qui la relient au champ. */
export function errorProps(errors: readonly FieldError[], fieldId: string) {
  const error = errors.find((e) => e.fieldId === fieldId);
  return {
    error,
    attributes:
      error === undefined
        ? {}
        : { 'aria-invalid': true as const, 'aria-describedby': `${fieldId}-erreur` },
  };
}

export function FieldMessage({
  fieldId,
  error,
}: Readonly<{ fieldId: string; error: FieldError | undefined }>) {
  if (error === undefined) return null;
  return (
    <p id={`${fieldId}-erreur`} className="field-error">
      Erreur : {error.message}
    </p>
  );
}

/**
 * Récapitulatif des erreurs en tête du formulaire, liens vers les champs. Il reçoit le focus au
 * chargement (page rechargée après chaque envoi) : `autofocus` sans JavaScript, `FocusOnMount` avec.
 */
export function ErrorSummary({ errors }: Readonly<{ errors: readonly FieldError[] }>) {
  const count = `${errors.length} erreur${errors.length > 1 ? 's' : ''}`;
  return (
    <section
      id={SUMMARY_ID}
      aria-labelledby={`${SUMMARY_ID}-titre`}
      tabIndex={-1}
      // Focus voulu : modèle du récapitulatif d'erreurs (focus sur le récapitulatif après l'envoi).
      // eslint-disable-next-line jsx-a11y/no-autofocus
      autoFocus
    >
      <h2 id={`${SUMMARY_ID}-titre`}>Le formulaire contient {count}</h2>
      <ul>
        {errors.map((error) => (
          <li key={error.fieldId}>
            <a href={`#${error.fieldId}`}>{error.message}</a>
          </li>
        ))}
      </ul>
      <FocusOnMount targetId={SUMMARY_ID} />
    </section>
  );
}

export function TextField(
  props: Readonly<{
    id: string;
    label: string;
    value: string;
    errors: readonly FieldError[];
    type?: 'text' | 'url';
    required?: boolean;
    autoComplete?: string;
  }>,
) {
  const { error, attributes } = errorProps(props.errors, props.id);
  return (
    <p className="field">
      <label htmlFor={props.id}>{props.label}</label>
      <input
        id={props.id}
        name={props.id}
        type={props.type ?? 'text'}
        defaultValue={props.value}
        required={props.required}
        autoComplete={props.autoComplete ?? 'off'}
        {...attributes}
      />
      <FieldMessage fieldId={props.id} error={error} />
    </p>
  );
}

/** Zone de texte de plusieurs lignes, avec son erreur. */
export function TextAreaField(
  props: Readonly<{
    id: string;
    label: string;
    value: string;
    errors: readonly FieldError[];
    rows?: number;
  }>,
) {
  const { error, attributes } = errorProps(props.errors, props.id);
  return (
    <p className="field">
      <label htmlFor={props.id}>{props.label}</label>
      <textarea
        id={props.id}
        name={props.id}
        defaultValue={props.value}
        rows={props.rows ?? 3}
        {...attributes}
      />
      <FieldMessage fieldId={props.id} error={error} />
    </p>
  );
}
