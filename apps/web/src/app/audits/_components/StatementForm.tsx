import {
  AUDITED_BY_VALUES,
  STATEMENT_FIELD_IDS,
  reviewPaths,
  type FieldError,
  type StatementFormFields,
} from '../../../server/services/index.ts';
import {
  Button,
  ButtonLink,
  ChoiceGroup,
  ConditionalFields,
  FormActions,
  FormSection,
} from '../../../ui/index.ts';
import { ErrorSummary, TextAreaField, TextField } from './fields.tsx';

const ONE_PER_LINE = 'Un élément par ligne.';

interface Props {
  auditId: string;
  fields: StatementFormFields;
  errors: FieldError[];
}

type TextFieldName = Exclude<keyof StatementFormFields, 'revision' | 'auditedBy'>;

/** Informations de la déclaration (spec 5.6, §5), sans JavaScript. */
export function StatementForm({ auditId, fields, errors }: Readonly<Props>) {
  const field = (name: TextFieldName) => ({
    id: STATEMENT_FIELD_IDS[name],
    value: fields[name],
    errors,
  });
  return (
    <>
      {errors.length > 0 && <ErrorSummary errors={errors} />}
      <p>
        Vous pouvez enregistrer une saisie incomplète. Les champs sans la mention « facultatif »
        sont nécessaires pour télécharger la déclaration.
      </p>
      {/* Contrôle par le serveur : messages reliés aux champs, en français. */}
      <form method="post" action={reviewPaths.saveStatement(auditId)} noValidate>
        <input type="hidden" name="revision" value={fields.revision} />
        <FormSection id="organisme-site" title="Organisme et site">
          <TextField
            {...field('organisation')}
            label="Organisme"
            hint="Nom complet avec son article, en tête de phrase : « La Ville des Tilleuls »."
          />
          <TextField {...field('siteName')} label="Nom du site" />
          <TextField
            {...field('siteUrl')}
            label="Adresse du site"
            type="url"
            hint="Adresse complète, par exemple https://exemple.fr/."
          />
          <TextField
            {...field('strategyUrl')}
            label="Adresse du schéma pluriannuel (facultatif)"
            type="url"
          />
          <TextField
            {...field('achievementsUrl')}
            label="Adresse du bilan des actions (facultatif)"
            type="url"
          />
          <TextField
            {...field('actionPlanUrl')}
            label="Adresse du plan d’action de l’année (facultatif)"
            type="url"
          />
        </FormSection>
        <FormSection id="audit" title="Audit">
          <AuditedBy fields={fields} errors={errors} />
          <TextField {...field('establishedOn')} label="Date d’établissement" type="date" />
          <TextField {...field('updatedOn')} label="Date de mise à jour (facultatif)" type="date" />
        </FormSection>
        <FormSection
          id="derogations-exemptions"
          title="Contenus dérogés et exemptés"
          description={
            <p>
              Ces contenus sont cités dans la déclaration ; ils ne changent pas le taux de
              conformité de l’audit.
            </p>
          }
        >
          <TextAreaField
            {...field('disproportionateBurden')}
            label="Dérogations pour charge disproportionnée (facultatif)"
            hint={`${ONE_PER_LINE} Expliquez la dérogation et indiquez l’alternative prévue.`}
          />
          <TextAreaField
            {...field('outOfScope')}
            label="Contenus non soumis à l’obligation (facultatif)"
            hint={ONE_PER_LINE}
          />
        </FormSection>
        <FormSection id="technique" title="Technique">
          <TextAreaField
            {...field('technologies')}
            label="Technologies utilisées"
            hint={`${ONE_PER_LINE} Par exemple HTML5, CSS, JavaScript.`}
          />
          <TextAreaField
            {...field('testEnvironments')}
            label="Environnements de test"
            hint={`${ONE_PER_LINE} Seulement ce que vous avez utilisé, par exemple « Firefox et NVDA ».`}
          />
          <TextAreaField
            {...field('tools')}
            label="Outils d’évaluation (facultatif)"
            hint={ONE_PER_LINE}
          />
        </FormSection>
        <FormSection
          id="contact"
          title="Contact"
          description={<p>Une adresse électronique ou un formulaire : l’un des deux suffit.</p>}
        >
          <TextField {...field('contactEmail')} label="Adresse électronique" type="email" />
          <TextField
            {...field('contactFormUrl')}
            label="Adresse du formulaire de contact"
            type="url"
          />
        </FormSection>
        <FormActions>
          <Button type="submit" variant="primary">
            Enregistrer
          </Button>
          <ButtonLink href={reviewPaths.statement(auditId)}>Annuler</ButtonLink>
        </FormActions>
      </form>
    </>
  );
}

/** Qui a réalisé l'audit ; le nom de l'entité n'est demandé que pour un audit externe. */
function AuditedBy({ fields, errors }: Readonly<Omit<Props, 'auditId'>>) {
  const name = STATEMENT_FIELD_IDS.auditedBy;
  const companyId = STATEMENT_FIELD_IDS.auditCompany;
  const { internal, external } = AUDITED_BY_VALUES;
  return (
    <>
      <ChoiceGroup legend="Audit réalisé">
        <p className="field">
          <input
            id={name}
            name={name}
            type="radio"
            value={internal}
            defaultChecked={fields.auditedBy === internal}
          />{' '}
          <label htmlFor={name}>En interne</label>
        </p>
        <p className="field">
          <input
            id={`${name}-externe`}
            name={name}
            type="radio"
            value={external}
            defaultChecked={fields.auditedBy === external}
            data-reveals=""
          />{' '}
          <label htmlFor={`${name}-externe`}>Par une autre entité</label>
        </p>
      </ChoiceGroup>
      <ConditionalFields
        open={fields.auditCompany !== '' || errors.some((error) => error.fieldId === companyId)}
      >
        <TextField
          id={companyId}
          label="Entité qui a réalisé l’audit"
          value={fields.auditCompany}
          errors={errors}
          hint="Après « réalisé par », par exemple « la société Exemple »."
        />
      </ConditionalFields>
    </>
  );
}
