import type { ReactNode } from 'react';
import styles from './DataTable.module.css';

export interface DataTableColumn {
  key: string;
  header: ReactNode;
  /** Largeur fixe (`4rem`, `20%`) ; dès qu'une colonne en a une, la disposition est fixe. */
  width?: string;
  /** Lignes empilées : cellule sans le nom de la colonne devant, sur toute la largeur (spec UI.5, §8). */
  unlabelled?: boolean;
}

export interface DataTableRow {
  key: string;
  /** Première cellule : en-tête de ligne (`th scope="row"`). */
  header: ReactNode;
  /** Autres cellules, dans l'ordre des colonnes suivant la première. */
  cells: ReactNode[];
}

export interface DataTableProps {
  /** Légende obligatoire : un tableau de données a toujours un titre. */
  caption: ReactNode;
  /** Toutes les colonnes, y compris celle des en-têtes de ligne. */
  columns: DataTableColumn[];
  rows: DataTableRow[];
  /**
   * Sur écran étroit, une ligne par bloc, chaque cellule précédée du nom de sa colonne (spec UI.1,
   * §5.3) : aucun mot coupé à 320 px. Pour un tableau de peu de colonnes. `medium` : en plus, jusqu'à
   * 64rem, la cellule sans nom de colonne sur toute la largeur et les autres côte à côte dessous, pour
   * un tableau qui a une colonne de texte long (spec UI.5, §8.4).
   */
  stackOnNarrow?: boolean | 'medium';
  /**
   * Légende masquée visuellement (spec UI.5, §5.2) : un titre visible la précède déjà ; elle reste le
   * nom du tableau pour les technologies d'assistance.
   */
  hiddenCaption?: boolean;
}

/** Tableau de données : légende, en-têtes de colonnes et de lignes. */
export function DataTable({
  caption,
  columns,
  rows,
  stackOnNarrow = false,
  hiddenCaption = false,
}: DataTableProps) {
  const fixed = columns.some((column) => column.width !== undefined);
  /** Nom de colonne repris devant la cellule (lignes empilées, en-tête textuel seulement). */
  const labelOf = (index: number) => {
    const column = columns[index + 1];
    const labelled = stackOnNarrow !== false && column?.unlabelled !== true;
    return labelled && typeof column?.header === 'string' ? { 'data-label': column.header } : {};
  };
  return (
    <table
      className={styles['table']}
      {...(stackOnNarrow === false
        ? {}
        : { 'data-stack': stackOnNarrow === 'medium' ? 'medium' : '' })}
      {...(fixed ? { 'data-fixed': '' } : {})}
    >
      <caption {...(hiddenCaption ? { className: 'visually-hidden' } : {})}>{caption}</caption>
      {fixed && (
        <colgroup>
          {columns.map((column) => (
            <col
              key={column.key}
              {...(column.width === undefined ? {} : { style: { width: column.width } })}
            />
          ))}
        </colgroup>
      )}
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column.key} scope="col">
              {column.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            <th scope="row">{row.header}</th>
            {row.cells.map((cell, index) => (
              <td key={columns[index + 1]?.key ?? index} {...labelOf(index)}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
