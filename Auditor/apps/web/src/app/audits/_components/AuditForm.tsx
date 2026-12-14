import { PAGE_TYPES } from '@a11y-auditor/core/store';
import {
  PAGE_TYPE_LABELS,
  type AuditFormFields,
  type AuditFormPage,
  type FieldError,
} from '../../../server/services/index.ts';
import { Button } from '../../../ui/index.ts';
import { ADD_PAGE_INTENT } from '../_lib/form-posts.ts';
import { ErrorSummary, FieldMessage, TextField, errorProps } from './fields.tsx';

interface Props {
  fields: AuditFormFields;
  rows: AuditFormPage[];
  errors: FieldError[];
  aiAvailable: boolean;
  submitLabel: string;
  /** Adresse de l'envoi (Route Handler). */
  action: string;
}

function PageRow({
  row,
  index,
  errors,
}: Readonly<{
  row: AuditFormPage;
  index: number;
  errors: readonly FieldError[];
}>) {
  const id = (name: string) => `page-${index}-${name}`;
  const type = errorProps(errors, id('type'));
  return (
    <fieldset>
      <legend>Page {index + 1}</legend>
      <TextField id={id('url')} label="Adresse" type="url" value={row.url} errors={errors} />
      <TextField id={id('label')} label="Libellé (facultatif)" value={row.label} errors={errors} />
      <p className="field">
        <label htmlFor={id('type')}>Type de page</label>
        <select id={id('type')} name={id('type')} defaultValue={row.type} {...type.attributes}>
          {PAGE_TYPES.map((value) => (
            <option key={value} value={value}>
              {PAGE_TYPE_LABELS[value]}
            </option>
          ))}
        </select>
        <FieldMessage fieldId={id('type')} error={type.error} />
      </p>
    </fieldset>
  );
}

/** Formulaire « Nouvel audit » et « Modifier » (spec 5.2, §6.1), sans JavaScript. */
export function AuditForm({
  fields,
  rows,
  errors,
  aiAvailable,
  submitLabel,
  action,
}: Readonly<Props>) {
  return (
    <>
      {errors.length > 0 && <ErrorSummary errors={errors} />}
      <form method="post" action={action}>
        <TextField id="name" label="Nom de l’audit" value={fields.name} errors={errors} required />
        <TextField
          id="auditor"
          label="Auditeur ou auditrice (facultatif)"
          value={fields.auditor}
          errors={errors}
          autoComplete="name"
        />
        <fieldset>
          <legend>Pages de l’échantillon</legend>
          <p>Indiquez au moins une adresse ; les lignes vides sont ignorées. 50 pages au plus.</p>
          {rows.map((row, index) => (
            // Les lignes n'ont pas d'identité propre : leur rang est leur nom de champ.
            <PageRow key={index} row={row} index={index} errors={errors} />
          ))}
          <p>
            <Button type="submit" name="intent" value={ADD_PAGE_INTENT} formNoValidate>
              Ajouter une page
            </Button>
          </p>
        </fieldset>
        {aiAvailable ? (
          <p className="field">
            <input id="noAi" name="noAi" type="checkbox" defaultChecked={fields.noAi} />{' '}
            <label htmlFor="noAi">Ne pas utiliser l’IA</label>
          </p>
        ) : (
          <p>L’IA n’est pas configurée : l’audit sera fait sans elle.</p>
        )}
        <p>
          <Button type="submit" variant="primary">
            {submitLabel}
          </Button>
        </p>
      </form>
    </>
  );
}
