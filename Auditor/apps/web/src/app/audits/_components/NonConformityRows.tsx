'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { FieldError, NonConformityFields } from '../../../server/services/index.ts';
// Imports directs : l'index de `ui/` tire des modules serveur.
import { Button } from '../../../ui/Button.tsx';
import { ChoiceGroup } from '../../../ui/ChoiceGroup.tsx';
import { FieldGroup } from '../../../ui/FieldGroup.tsx';
import { IconButton } from '../../../ui/IconButton.tsx';
import { FieldMessage, TextAreaField, errorProps } from './fields.tsx';
import { rowErrors } from './row-errors.ts';

const IMPACT_CHOICES = [
  { value: '', id: 'non-precise', label: 'Non précisé' },
  { value: 'mineur', id: 'mineur', label: 'Mineur' },
  { value: 'majeur', id: 'majeur', label: 'Majeur' },
  { value: 'bloquant', id: 'bloquant', label: 'Bloquant' },
] as const;

interface Props {
  rows: NonConformityFields[];
  /** Carte vierge, ajoutée sur place. */
  blank: NonConformityFields;
  errors: FieldError[];
  /** Carte qui reçoit le focus à l'arrivée (action faite par le serveur, sans JavaScript). */
  focusRow: number | null;
  maxRows: number;
  /** Valeurs de `intent` : ajouter ; retirer, suivie du rang. */
  intents: { add: string; remove: string };
}

/** Carte affichée : clé stable (les champs suivent la carte), rang d'origine (ses erreurs). */
interface Entry {
  key: number;
  origin: number | null;
  row: NonConformityFields;
}

function NonConformityRow({
  entry,
  index,
  errors,
  removeIntent,
  focusOnLoad,
  onRemove,
}: Readonly<{
  entry: Entry;
  index: number;
  errors: readonly FieldError[];
  removeIntent: string;
  focusOnLoad: boolean;
  onRemove: (event: MouseEvent<HTMLButtonElement>, index: number) => void;
}>) {
  const id = (name: string) => `nc-${index}-${name}`;
  const ownErrors = rowErrors(errors, 'nc', entry.origin, index);
  const impact = errorProps(ownErrors, id('impact-non-precise'));
  const { row } = entry;
  return (
    <FieldGroup
      legend={`Non-conformité ${index + 1}`}
      actions={
        <IconButton
          type="submit"
          name="intent"
          value={`${removeIntent}${index}`}
          icon="×"
          label={`Retirer la non-conformité ${index + 1}`}
          onClick={(event) => onRemove(event, index)}
        />
      }
    >
      <input type="hidden" name={id('source')} value={row.source} />
      <TextAreaField
        id={id('description')}
        label="Description"
        value={row.description}
        errors={ownErrors}
        focusOnLoad={focusOnLoad}
      />
      <TextAreaField
        id={id('recommandation')}
        label="Recommandation (facultative)"
        value={row.recommendation}
        errors={ownErrors}
      />
      <ChoiceGroup legend="Impact pour l’utilisateur">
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
      </ChoiceGroup>
      <p className="field">
        <input
          id={id('facile')}
          name={id('facile')}
          type="checkbox"
          defaultChecked={row.quickWin}
        />{' '}
        <label htmlFor={id('facile')}>Facile à corriger</label>
      </p>
    </FieldGroup>
  );
}

/**
 * Non-conformités d'un critère (spec UI.6, §3.5), sur le modèle de `PageRows`. Avec JavaScript,
 * ajouter et retirer se fait sur place : focus déplacé, annonce dans une zone de statut. Sans
 * JavaScript, chaque bouton envoie le formulaire et le serveur le réaffiche. Dans les deux cas, rien
 * n'est enregistré avant « Enregistrer ».
 */
export function NonConformityRows({
  rows,
  blank,
  errors,
  focusRow,
  maxRows,
  intents,
}: Readonly<Props>) {
  const nextKey = useRef(rows.length);
  const [entries, setEntries] = useState<Entry[]>(() =>
    rows.map((row, index) => ({ key: index, origin: index, row })),
  );
  const [enhanced, setEnhanced] = useState(false);
  const [focusKey, setFocusKey] = useState<number | null>(null);
  const [announce, setAnnounce] = useState('');

  useEffect(() => setEnhanced(true), []);
  useEffect(() => {
    if (focusKey === null) return;
    const index = entries.findIndex((entry) => entry.key === focusKey);
    if (index >= 0) document.getElementById(`nc-${index}-description`)?.focus();
  }, [focusKey, entries]);

  const blankEntry = (): Entry => ({ key: nextKey.current++, origin: null, row: blank });

  const addRow = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (entries.length >= maxRows) return;
    const added = blankEntry();
    setEntries([...entries, added]);
    setFocusKey(added.key);
    setAnnounce(`Non-conformité ${entries.length + 1} ajoutée.`);
  };

  const removeRow = (event: MouseEvent<HTMLButtonElement>, index: number) => {
    event.preventDefault();
    const kept = entries.filter((_, rank) => rank !== index);
    // La dernière retirée laisse une carte vierge : il y a toujours où écrire.
    const next = kept.length === 0 ? [blankEntry()] : kept;
    setEntries(next);
    setFocusKey(next[Math.min(index, next.length - 1)]?.key ?? null);
    setAnnounce(`Non-conformité ${index + 1} retirée.`);
  };

  return (
    <>
      {entries.map((entry, index) => (
        <NonConformityRow
          key={entry.key}
          entry={entry}
          index={index}
          errors={errors}
          removeIntent={intents.remove}
          focusOnLoad={index === focusRow}
          onRemove={removeRow}
        />
      ))}
      <p>
        <Button
          type="submit"
          name="intent"
          value={intents.add}
          onClick={addRow}
          // Marque la prise en charge par React (les tests attendent ce moment).
          data-enhanced={enhanced ? 'nc' : undefined}
        >
          Ajouter une non-conformité
        </Button>
      </p>
      <p role="status" className="visually-hidden">
        {announce}
      </p>
    </>
  );
}
