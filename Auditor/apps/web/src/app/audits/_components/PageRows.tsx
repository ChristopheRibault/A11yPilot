'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { AuditFormPage, FieldError } from '../../../server/services/index.ts';
// Imports directs : l'index de `ui/` tire des modules serveur.
import { Button } from '../../../ui/Button.tsx';
import { FieldGroup } from '../../../ui/FieldGroup.tsx';
import { IconButton } from '../../../ui/IconButton.tsx';
import { ADD_PAGE_INTENT, rowIntent } from '../_lib/intents.ts';
import { FieldMessage, TextField, errorProps } from './fields.tsx';

export interface PageTypeOption {
  value: string;
  label: string;
}

interface Props {
  rows: AuditFormPage[];
  errors: FieldError[];
  typeOptions: PageTypeOption[];
  /** Ligne qui reçoit le focus à l'arrivée (action faite par le serveur, sans JavaScript). */
  focusRow: number | null;
  /** Nombre de lignes au plus. */
  maxRows: number;
  /** Type d'une ligne vierge. */
  blankType: string;
}

/** Ligne affichée : clé stable (les champs suivent la ligne), rang d'origine (ses erreurs). */
interface Entry {
  key: number;
  origin: number | null;
  row: AuditFormPage;
}

type RowKind = 'up' | 'down' | 'remove';

/** Élément à focaliser après une action : bouton d'une ligne, ou son adresse. */
type FocusTarget = { key: number; on: RowKind | 'url' } | null;

/** Erreurs du rang d'origine, renommées pour le rang affiché. */
function errorsFor(errors: readonly FieldError[], origin: number | null, index: number) {
  if (origin === null) return [];
  const prefix = `page-${origin}-`;
  return errors
    .filter((error) => error.fieldId.startsWith(prefix))
    .map((error) => ({ ...error, fieldId: `page-${index}-${error.fieldId.slice(prefix.length)}` }));
}

function PageRow({
  entry,
  index,
  count,
  errors,
  typeOptions,
  focusOnLoad,
  onAction,
}: Readonly<{
  entry: Entry;
  index: number;
  count: number;
  errors: readonly FieldError[];
  typeOptions: readonly PageTypeOption[];
  focusOnLoad: boolean;
  onAction: (event: MouseEvent<HTMLButtonElement>, kind: RowKind, index: number) => void;
}>) {
  const id = (name: string) => `page-${index}-${name}`;
  const rowErrors = errorsFor(errors, entry.origin, index);
  const type = errorProps(rowErrors, id('type'));
  const n = index + 1;
  const action = (kind: RowKind, icon: string, label: string) => (
    <IconButton
      type="submit"
      name="intent"
      value={rowIntent[kind](index)}
      formNoValidate
      icon={icon}
      label={label}
      data-row-action={kind}
      onClick={(event) => onAction(event, kind, index)}
    />
  );
  return (
    <FieldGroup
      legend={`Page ${n}`}
      row
      actions={
        <>
          {index > 0 && action('up', '↑', `Monter la page ${n}`)}
          {index < count - 1 && action('down', '↓', `Descendre la page ${n}`)}
          {count > 1 && action('remove', '×', `Retirer la page ${n}`)}
        </>
      }
    >
      <TextField
        id={id('url')}
        label="Adresse"
        type="url"
        value={entry.row.url}
        errors={rowErrors}
        focusOnLoad={focusOnLoad}
      />
      <TextField
        id={id('label')}
        label="Libellé (facultatif)"
        value={entry.row.label}
        errors={rowErrors}
      />
      <p className="field">
        <label htmlFor={id('type')}>Type de page</label>
        <select
          id={id('type')}
          name={id('type')}
          defaultValue={entry.row.type}
          {...type.attributes}
        >
          {typeOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <FieldMessage fieldId={id('type')} error={type.error} />
      </p>
    </FieldGroup>
  );
}

/**
 * Pages de l'échantillon (spec UI.2, §8 et §9). Avec JavaScript, ajouter, retirer et déplacer une
 * ligne se fait sur place, sans envoi : focus déplacé, annonce dans une zone de statut. Sans
 * JavaScript (ou avant la prise en charge par React), chaque bouton envoie le formulaire et le
 * serveur le réaffiche.
 */
export function PageRows({ rows, errors, typeOptions, focusRow, maxRows, blankType }: Props) {
  const nextKey = useRef(rows.length);
  const [entries, setEntries] = useState<Entry[]>(() =>
    rows.map((row, index) => ({ key: index, origin: index, row })),
  );
  const [enhanced, setEnhanced] = useState(false);
  const [focus, setFocus] = useState<FocusTarget>(null);
  const [announce, setAnnounce] = useState('');

  useEffect(() => setEnhanced(true), []);
  useEffect(() => {
    if (focus === null) return;
    const index = entries.findIndex((entry) => entry.key === focus.key);
    if (index < 0) return;
    const target =
      focus.on === 'url'
        ? document.getElementById(`page-${index}-url`)
        : document
            .getElementById(`page-${index}-url`)
            ?.closest('fieldset')
            ?.querySelector<HTMLElement>(`[data-row-action="${focus.on}"]`);
    target?.focus();
  }, [focus, entries]);

  const addRow = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (entries.length >= maxRows) return;
    const key = nextKey.current++;
    setEntries([...entries, { key, origin: null, row: { url: '', label: '', type: blankType } }]);
    setFocus({ key, on: 'url' });
    setAnnounce(`Page ${entries.length + 1} ajoutée.`);
  };

  const onAction = (event: MouseEvent<HTMLButtonElement>, kind: RowKind, index: number) => {
    event.preventDefault();
    const next = [...entries];
    const entry = next[index];
    if (entry === undefined) return;
    if (kind === 'remove') {
      if (next.length === 1) return;
      next.splice(index, 1);
      const taking = next[Math.min(index, next.length - 1)];
      setEntries(next);
      setFocus(taking === undefined ? null : { key: taking.key, on: 'url' });
      setAnnounce(`Page ${index + 1} retirée.`);
      return;
    }
    const target = kind === 'up' ? index - 1 : index + 1;
    const other = next[target];
    if (other === undefined) return;
    next[target] = entry;
    next[index] = other;
    setEntries(next);
    // Même bouton s'il existe encore à la nouvelle place, sinon l'autre bouton de déplacement.
    const edge = kind === 'up' ? target === 0 : target === next.length - 1;
    setFocus({ key: entry.key, on: edge ? (kind === 'up' ? 'down' : 'up') : kind });
    setAnnounce(`Page ${index + 1} déplacée en position ${target + 1}.`);
  };

  return (
    <>
      {entries.map((entry, index) => (
        <PageRow
          key={entry.key}
          entry={entry}
          index={index}
          count={entries.length}
          errors={errors}
          typeOptions={typeOptions}
          focusOnLoad={index === focusRow}
          onAction={onAction}
        />
      ))}
      <p>
        <Button
          type="submit"
          name="intent"
          value={ADD_PAGE_INTENT}
          formNoValidate
          onClick={addRow}
          // Marque la prise en charge par React (les tests attendent ce moment).
          data-enhanced={enhanced ? 'pages' : undefined}
        >
          Ajouter une page
        </Button>
      </p>
      <p role="status" className="visually-hidden">
        {announce}
      </p>
    </>
  );
}
