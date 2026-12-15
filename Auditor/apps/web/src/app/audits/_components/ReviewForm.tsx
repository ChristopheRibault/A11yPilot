import {
  FINAL_STATUS_LABELS,
  NOT_TESTED,
  REVIEW_INTENTS,
  blankNonConformity,
  isBlankNonConformity,
  type CriterionScreen,
  type FieldError,
  type NonConformityFields,
  type ReviewFormFields,
} from '../../../server/services/index.ts';
import {
  Button,
  ChoiceGroup,
  ConditionalFields,
  DefaultSubmit,
  FormActions,
  Notice,
  SplitLayout,
} from '../../../ui/index.ts';
import { FieldMessage, TextAreaField, TextField, errorProps } from './fields.tsx';
import { NonConformityRows } from './NonConformityRows.tsx';
import { Proposal } from './Proposal.tsx';

// Formulaire de saisie d'un critère (spec 5.3, §6.3 ; UI.6, §3.4) : formulaire HTML ordinaire, utile
// sans JavaScript. Il englobe la proposition de l'outil, dont les boutons de reprise l'envoient : un
// bouton par défaut invisible, en tête, garde « Enregistrer » pour la touche Entrée.

interface Props {
  screen: CriterionScreen;
  fields: ReviewFormFields;
  rows: NonConformityFields[];
  errors: FieldError[];
  /** Non-conformité qui reçoit le focus (ajoutée ou retirée sans JavaScript). */
  focusRow: number | null;
  /** Nombre de non-conformités au plus. */
  maxRows: number;
}

const STATUS_CHOICES = ['C', 'NC', 'NA', NOT_TESTED] as const;

export function ReviewForm(props: Readonly<Props>) {
  const { screen, fields } = props;
  return (
    <form id="saisie" method="post" action={screen.saveHref}>
      <DefaultSubmit name="intent" value={REVIEW_INTENTS.save} />
      <input type="hidden" name="revision" value={fields.revision} />
      <input type="hidden" name="origine" value={fields.origin} />
      <SplitLayout start={<Proposal screen={screen} />} end={<Entry {...props} />} />
    </form>
  );
}

function Entry({ screen, fields, rows, errors, focusRow, maxRows }: Readonly<Props>) {
  // Déjà remplies ou en erreur : visibles quel que soit le statut.
  const shown =
    rows.some((row) => !isBlankNonConformity(row)) ||
    errors.some((error) => error.fieldId.startsWith('nc-'));
  return (
    <section aria-labelledby="saisie-titre">
      <h2 id="saisie-titre">Saisie</h2>
      <StatusField value={fields.status} errors={errors} />
      <ConditionalFields open={shown}>
        <h3>Non-conformités</h3>
        {screen.ignoredNonConformities > 0 && (
          <IgnoredNotice count={screen.ignoredNonConformities} />
        )}
        <p className="field-hint">Une non-conformité vide est ignorée.</p>
        <NonConformityRows
          rows={rows}
          blank={blankNonConformity()}
          errors={errors}
          focusRow={focusRow}
          maxRows={maxRows}
          intents={{ add: REVIEW_INTENTS.add, remove: REVIEW_INTENTS.remove }}
        />
      </ConditionalFields>
      <TextAreaField
        id="commentaire"
        label="Commentaire (facultatif)"
        value={fields.comment}
        errors={errors}
      />
      <TextField
        id="motif"
        label="Motif du changement (facultatif)"
        hint="Noté dans le journal si le statut change."
        value={fields.reason}
        errors={errors}
      />
      <FormActions>
        <Button type="submit" variant="primary" name="intent" value={REVIEW_INTENTS.save}>
          Enregistrer
        </Button>
        {screen.nextHref !== null && (
          <Button type="submit" name="intent" value={REVIEW_INTENTS.saveNext}>
            Enregistrer et passer au critère suivant
          </Button>
        )}
      </FormActions>
    </section>
  );
}

function StatusField({ value, errors }: Readonly<{ value: string; errors: FieldError[] }>) {
  const { error, attributes } = errorProps(errors, 'statut-C');
  return (
    <ChoiceGroup legend="Statut">
      {STATUS_CHOICES.map((status) => (
        <p key={status} className="field">
          <input
            id={`statut-${status}`}
            type="radio"
            name="statut"
            value={status}
            defaultChecked={value === status}
            // « Non conforme » fait apparaître les non-conformités (`ConditionalFields`).
            {...(status === 'NC' ? { 'data-reveals': '' } : {})}
            {...(status === 'C' ? attributes : {})}
          />{' '}
          <label htmlFor={`statut-${status}`}>{FINAL_STATUS_LABELS[status]}</label>
        </p>
      ))}
      <FieldMessage fieldId="statut-C" error={error} />
    </ChoiceGroup>
  );
}

function IgnoredNotice({ count }: Readonly<{ count: number }>) {
  const plural = count > 1;
  return (
    <Notice variant="warning">
      <p>
        {count} non-conformité{plural ? 's' : ''} enregistrée{plural ? 's' : ''}{' '}
        {plural ? 'ne comptent' : 'ne compte'} pas tant que le statut n’est pas « Non conforme ».
      </p>
    </Notice>
  );
}
