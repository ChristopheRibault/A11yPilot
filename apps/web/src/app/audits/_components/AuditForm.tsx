import { PAGE_TYPES } from '@a11y-auditor/core/store';
import {
  BLANK_PAGE_TYPE,
  MAX_FORM_PAGES,
  PAGE_TYPE_LABELS,
  type AuditFormFields,
  type AuditFormPage,
  type FieldError,
} from '../../../server/services/index.ts';
import { Button, ButtonLink, FormActions, FormSection, Notice } from '../../../ui/index.ts';
import { ErrorSummary, TextField } from './fields.tsx';
import { PageRows } from './PageRows.tsx';

interface Props {
  fields: AuditFormFields;
  rows: AuditFormPage[];
  errors: FieldError[];
  aiAvailable: boolean;
  submitLabel: string;
  /** Adresse de l'envoi (Route Handler). */
  action: string;
  /** Lien « Annuler » : liste des audits, ou vue d'ensemble de l'audit modifié (spec UI.2, §4). */
  cancelHref: string;
  /** Ligne ajoutée par le serveur (sans JavaScript) : son adresse reçoit le focus (spec UI.2, §8). */
  focusRow: number | null;
}

const AI_HINT_ID = 'noAi-aide';

/** Types de page proposés, dans l'ordre du RGAA. */
const TYPE_OPTIONS = PAGE_TYPES.map((value) => ({ value, label: PAGE_TYPE_LABELS[value] }));

/** Explication de la section des pages : aides données une seule fois (spec UI.2, §4, choix 4). */
const PAGES_DESCRIPTION = (
  <>
    <p>
      Indiquez au moins une adresse, 50 au plus. Les boutons de chaque page la montent, la
      descendent ou la retirent ; une page sans adresse est ignorée.
    </p>
    <ul>
      <li>Adresse : adresse complète, par exemple https://exemple.fr/contact.</li>
      <li>
        Libellé : nom court affiché dans la grille et le rapport ; sinon, le titre de la page.
      </li>
      <li>
        Type de page : pages attendues dans l’échantillon du RGAA (accueil, contact, mentions
        légales…).
      </li>
    </ul>
  </>
);

/** Formulaire « Nouvel audit » et « Modifier » (spec 5.2, §6.1 ; UI.2, §5.3), sans JavaScript. */
export function AuditForm({
  fields,
  rows,
  errors,
  aiAvailable,
  submitLabel,
  action,
  cancelHref,
  focusRow,
}: Readonly<Props>) {
  return (
    <>
      {errors.length > 0 && <ErrorSummary errors={errors} />}
      <form method="post" action={action}>
        <FormSection id="informations" title="Informations">
          <TextField
            id="name"
            label="Nom de l’audit"
            value={fields.name}
            errors={errors}
            required
            hint="Par exemple le nom du site ou du service audité."
          />
          <TextField
            id="auditor"
            label="Auditeur ou auditrice (facultatif)"
            value={fields.auditor}
            errors={errors}
            autoComplete="name"
          />
        </FormSection>
        <FormSection id="pages" title="Pages de l’échantillon" description={PAGES_DESCRIPTION}>
          <PageRows
            rows={rows}
            errors={errors}
            typeOptions={TYPE_OPTIONS}
            focusRow={focusRow}
            maxRows={MAX_FORM_PAGES}
            blankType={BLANK_PAGE_TYPE}
          />
        </FormSection>
        <FormSection id="ia" title="Intelligence artificielle">
          {aiAvailable ? (
            <>
              <p className="field">
                <input
                  id="noAi"
                  name="noAi"
                  type="checkbox"
                  defaultChecked={fields.noAi}
                  aria-describedby={AI_HINT_ID}
                />{' '}
                <label htmlFor="noAi">Ne pas utiliser l’IA</label>
              </p>
              <p id={AI_HINT_ID} className="field-hint">
                L’IA juge la pertinence des alternatives d’images, des intitulés de liens, du titre
                de la page et des étiquettes de champs. Seuls ces extraits sont envoyés au
                fournisseur.
              </p>
            </>
          ) : (
            <Notice>L’IA n’est pas configurée : l’audit sera fait sans elle.</Notice>
          )}
        </FormSection>
        <FormActions>
          <Button type="submit" variant="primary">
            {submitLabel}
          </Button>
          <ButtonLink href={cancelHref}>Annuler</ButtonLink>
        </FormActions>
      </form>
    </>
  );
}
