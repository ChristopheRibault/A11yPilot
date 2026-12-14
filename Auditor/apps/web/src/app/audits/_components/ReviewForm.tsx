import {
  FINAL_STATUS_LABELS,
  NOT_TESTED,
  REVIEW_INTENTS,
  type CriterionScreen,
  type FieldError,
  type FindingGroup,
  type NonConformityFields,
  type ReviewFormFields,
} from '../../../server/services/index.ts';
import { Button, DefaultSubmit, StatusTag } from '../../../ui/index.ts';
import { FieldMessage, TextAreaField, TextField, errorProps } from './fields.tsx';
import { FindingDetails } from './FindingDetails.tsx';

// Formulaire de saisie d'un critère (spec 5.3, §6.3) : formulaire HTML ordinaire, sans JavaScript.
// Il englobe la proposition de l'outil, dont les boutons de reprise l'envoient : un bouton par défaut
// invisible, en tête, garde « Enregistrer » pour la touche Entrée.

interface Props {
  screen: CriterionScreen;
  fields: ReviewFormFields;
  rows: NonConformityFields[];
  errors: FieldError[];
}

const STATUS_CHOICES = ['C', 'NC', 'NA', NOT_TESTED] as const;

const IMPACT_CHOICES = [
  { value: '', id: 'non-precise', label: 'Non précisé' },
  { value: 'mineur', id: 'mineur', label: 'Mineur' },
  { value: 'majeur', id: 'majeur', label: 'Majeur' },
  { value: 'bloquant', id: 'bloquant', label: 'Bloquant' },
] as const;

const LEVEL_LABELS: Readonly<Record<FindingGroup['level'], string>> = {
  certain: 'Certain',
  review: 'À vérifier',
  ai: 'Proposition de l’IA',
};

export function ReviewForm({ screen, fields, rows, errors }: Readonly<Props>) {
  return (
    <form id="saisie" method="post" action={screen.saveHref}>
      <DefaultSubmit name="intent" value={REVIEW_INTENTS.save} />
      <input type="hidden" name="revision" value={fields.revision} />
      <input type="hidden" name="origine" value={fields.origin} />
      <Proposal screen={screen} />
      <section aria-labelledby="saisie-titre">
        <h2 id="saisie-titre">Saisie</h2>
        <StatusField value={fields.status} errors={errors} />
        <TextField
          id="motif"
          label="Motif du changement (facultatif)"
          value={fields.reason}
          errors={errors}
        />
        <TextAreaField
          id="commentaire"
          label="Commentaire (facultatif)"
          value={fields.comment}
          errors={errors}
        />
        <fieldset>
          <legend>Non-conformités</legend>
          {screen.ignoredNonConformities > 0 && (
            <IgnoredNotice count={screen.ignoredNonConformities} />
          )}
          <p>Une non-conformité vide est ignorée.</p>
          {rows.map((row, index) => (
            // Les lignes n'ont pas d'identité propre : leur rang est leur nom de champ.
            <NonConformityRow key={index} row={row} index={index} errors={errors} />
          ))}
          <p>
            <Button type="submit" name="intent" value={REVIEW_INTENTS.add}>
              Ajouter une non-conformité
            </Button>
          </p>
        </fieldset>
        <p>
          <Button type="submit" variant="primary" name="intent" value={REVIEW_INTENTS.save}>
            Enregistrer
          </Button>{' '}
          {screen.nextHref !== null && (
            <Button type="submit" name="intent" value={REVIEW_INTENTS.saveNext}>
              Enregistrer et passer au critère suivant
            </Button>
          )}
        </p>
      </section>
    </form>
  );
}

/** Proposition de l'outil : statut, détecteurs, constats regroupés, boutons de reprise. */
export function Proposal({ screen }: Readonly<{ screen: CriterionScreen }>) {
  const { proposal } = screen;
  const list = (ids: string[]) => (ids.length === 0 ? 'Aucun' : ids.join(', '));
  return (
    <section aria-labelledby="proposition">
      <h2 id="proposition">Proposition de l’outil</h2>
      <dl>
        <dt>Statut proposé</dt>
        <dd>
          <StatusTag status={proposal.status} />
        </dd>
        <dt>Détecteurs qui couvrent le critère</dt>
        <dd>{list(proposal.coveredBy)}</dd>
        {proposal.failedDetectors.length > 0 && (
          <>
            <dt>Détecteurs en échec</dt>
            <dd>{list(proposal.failedDetectors)}</dd>
          </>
        )}
        {proposal.notApplicableBy.length > 0 && (
          <>
            <dt>Non applicable proposé par</dt>
            <dd>{list(proposal.notApplicableBy)}</dd>
          </>
        )}
      </dl>
      {screen.editable && proposal.proposedFinal !== null && (
        <p>
          <Button type="submit" name="intent" value={REVIEW_INTENTS.takeProposal}>
            Reprendre la proposition
          </Button>{' '}
          Préremplit la saisie (statut « {FINAL_STATUS_LABELS[proposal.proposedFinal]} »
          {proposal.proposedFinal === 'NC' && ' et non-conformités rédigées'}) ; rien n’est
          enregistré avant « Enregistrer ».
        </p>
      )}
      {proposal.groups.length === 0 ? (
        <p>Aucun constat pour ce critère.</p>
      ) : (
        <>
          <h3>Constats</h3>
          <ul>
            {proposal.groups.map((group) => (
              <FindingGroupItem key={group.source} group={group} editable={screen.editable} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function FindingGroupItem({
  group,
  editable,
}: Readonly<{ group: CriterionScreen['proposal']['groups'][number]; editable: boolean }>) {
  return (
    <li>
      <p>
        <strong>{LEVEL_LABELS[group.level]}</strong> ({group.source}) : {group.message}
        {group.count > 1 && ` (${group.count} constats)`}
      </p>
      {group.selectors.length > 0 && (
        <ul>
          {group.selectors.map((selector) => (
            <li key={selector}>
              <code>{selector}</code>
            </li>
          ))}
        </ul>
      )}
      {group.recommendation !== null && <p>{group.recommendation}</p>}
      <FindingDetails findings={group.findings} />
      {editable && (
        <p>
          <Button
            type="submit"
            name="intent"
            value={`${REVIEW_INTENTS.takeFinding}${group.source}`}
          >
            Reprendre comme non-conformité
          </Button>
        </p>
      )}
    </li>
  );
}

function StatusField({ value, errors }: Readonly<{ value: string; errors: FieldError[] }>) {
  const { error, attributes } = errorProps(errors, 'statut-C');
  return (
    <fieldset>
      <legend>Statut</legend>
      {STATUS_CHOICES.map((status) => (
        <p key={status} className="field">
          <input
            id={`statut-${status}`}
            type="radio"
            name="statut"
            value={status}
            defaultChecked={value === status}
            {...(status === 'C' ? attributes : {})}
          />{' '}
          <label htmlFor={`statut-${status}`}>{FINAL_STATUS_LABELS[status]}</label>
        </p>
      ))}
      <FieldMessage fieldId="statut-C" error={error} />
    </fieldset>
  );
}

function IgnoredNotice({ count }: Readonly<{ count: number }>) {
  const plural = count > 1;
  return (
    <p>
      {count} non-conformité{plural ? 's' : ''} enregistrée{plural ? 's' : ''}{' '}
      {plural ? 'ne comptent' : 'ne compte'} pas tant que le statut n’est pas « Non conforme ».
    </p>
  );
}

function NonConformityRow({
  row,
  index,
  errors,
}: Readonly<{ row: NonConformityFields; index: number; errors: FieldError[] }>) {
  const id = (name: string) => `nc-${index}-${name}`;
  const impact = errorProps(errors, id('impact-non-precise'));
  return (
    <fieldset>
      <legend>Non-conformité {index + 1}</legend>
      <input type="hidden" name={id('source')} value={row.source} />
      <TextAreaField
        id={id('description')}
        label="Description"
        value={row.description}
        errors={errors}
      />
      <TextAreaField
        id={id('recommandation')}
        label="Recommandation (facultative)"
        value={row.recommendation}
        errors={errors}
      />
      <fieldset>
        <legend>Impact pour l’utilisateur</legend>
        {IMPACT_CHOICES.map((choice) => (
          <p key={choice.id} className="field">
            <input
              id={id(`impact-${choice.id}`)}
              type="radio"
              name={id('impact')}
              value={choice.value}
              defaultChecked={row.impact === choice.value}
              {...(choice.id === 'non-precise' ? impact.attributes : {})}
            />{' '}
            <label htmlFor={id(`impact-${choice.id}`)}>{choice.label}</label>
          </p>
        ))}
        <FieldMessage fieldId={id('impact-non-precise')} error={impact.error} />
      </fieldset>
      <p className="field">
        <input
          id={id('facile')}
          name={id('facile')}
          type="checkbox"
          defaultChecked={row.quickWin}
        />{' '}
        <label htmlFor={id('facile')}>Facile à corriger</label>
      </p>
      <p className="field">
        <input
          id={id('supprimer')}
          name={id('supprimer')}
          type="checkbox"
          defaultChecked={row.remove}
        />{' '}
        <label htmlFor={id('supprimer')}>Supprimer cette non-conformité</label>
      </p>
    </fieldset>
  );
}
