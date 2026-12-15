import type { FieldError } from '../../../server/services/index.ts';
// Import direct (pas l'index de `ui/`, qui tire des modules serveur) : `PageRows`, composant
// client, utilise ces champs.
import { ErrorSummary as ErrorSummaryBox } from '../../../ui/ErrorSummary.tsx';
import { FocusOnMount } from './FocusOnMount.tsx';

// Éléments communs des formulaires (spec 5.2, §6.1 ; 5.3, §6.3 ; UI.2, §5.3) : récapitulatif
// d'erreurs, champs.

const SUMMARY_ID = 'erreurs';

/**
 * Erreur d'un champ et attributs qui la relient au champ : aide (`<id>-aide`, si `hasHint`) puis
 * erreur (`<id>-erreur`) dans `aria-describedby`.
 */
export function errorProps(errors: readonly FieldError[], fieldId: string, hasHint = false) {
  const error = errors.find((e) => e.fieldId === fieldId);
  const describedBy = [
    ...(hasHint ? [`${fieldId}-aide`] : []),
    ...(error === undefined ? [] : [`${fieldId}-erreur`]),
  ];
  return {
    error,
    attributes: {
      ...(error === undefined ? {} : { 'aria-invalid': true as const }),
      ...(describedBy.length === 0 ? {} : { 'aria-describedby': describedBy.join(' ') }),
    },
  };
}

/** Aide d'un champ, sous son étiquette. */
function FieldHint({ fieldId, hint }: Readonly<{ fieldId: string; hint: string | undefined }>) {
  if (hint === undefined) return null;
  return (
    <span id={`${fieldId}-aide`} className="field-hint">
      {hint}
    </span>
  );
}

export function FieldMessage({
  fieldId,
  error,
}: Readonly<{ fieldId: string; error: FieldError | undefined }>) {
  if (error === undefined) return null;
  return (
    // `span` : le message vit dans le bloc `p.field` du champ (un `p` n'en contient pas d'autre).
    <span id={`${fieldId}-erreur`} className="field-error">
      Erreur : {error.message}
    </span>
  );
}

/**
 * Récapitulatif des erreurs en tête du formulaire, liens vers les champs. Il reçoit le focus au
 * chargement (page rechargée après chaque envoi) : `autofocus` sans JavaScript, `FocusOnMount` avec.
 */
export function ErrorSummary({ errors }: Readonly<{ errors: readonly FieldError[] }>) {
  const count = `${errors.length} erreur${errors.length > 1 ? 's' : ''}`;
  return (
    <ErrorSummaryBox
      id={SUMMARY_ID}
      title={`Le formulaire contient ${count}`}
      items={errors.map((error) => ({ href: `#${error.fieldId}`, label: error.message }))}
    >
      <FocusOnMount targetId={SUMMARY_ID} />
    </ErrorSummaryBox>
  );
}

export function TextField(
  props: Readonly<{
    id: string;
    label: string;
    value: string;
    errors: readonly FieldError[];
    type?: 'text' | 'url' | 'email' | 'date';
    required?: boolean;
    autoComplete?: string;
    /** Aide sous l'étiquette, reliée au champ (spec UI.2, §5.3). */
    hint?: string;
    /** Focus à l'arrivée (ligne ajoutée sans JavaScript, spec UI.2, §8). */
    focusOnLoad?: boolean;
  }>,
) {
  const { error, attributes } = errorProps(props.errors, props.id, props.hint !== undefined);
  return (
    <p className="field">
      <label htmlFor={props.id}>{props.label}</label>
      <FieldHint fieldId={props.id} hint={props.hint} />
      <input
        id={props.id}
        name={props.id}
        type={props.type ?? 'text'}
        defaultValue={props.value}
        required={props.required}
        autoComplete={props.autoComplete ?? 'off'}
        // Focus voulu : la ligne que l'on vient d'ajouter (sinon la page revient en haut).
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus={props.focusOnLoad}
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
    /** Aide sous l'étiquette, reliée au champ. */
    hint?: string;
    /** Focus à l'arrivée (non-conformité ajoutée ou retirée sans JavaScript, spec UI.6, §3.5). */
    focusOnLoad?: boolean;
  }>,
) {
  const { error, attributes } = errorProps(props.errors, props.id, props.hint !== undefined);
  return (
    <p className="field">
      <label htmlFor={props.id}>{props.label}</label>
      <FieldHint fieldId={props.id} hint={props.hint} />
      <textarea
        id={props.id}
        name={props.id}
        defaultValue={props.value}
        rows={props.rows ?? 3}
        // Focus voulu : la carte que l'on vient d'ajouter, ou qui prend la place de la retirée.
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus={props.focusOnLoad}
        {...attributes}
      />
      <FieldMessage fieldId={props.id} error={error} />
    </p>
  );
}
