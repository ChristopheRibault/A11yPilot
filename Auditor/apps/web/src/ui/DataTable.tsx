import type { ReactNode } from 'react';
import styles from './DataTable.module.css';

export interface DataTableColumn {
  key: string;
  header: ReactNode;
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
   * §5.3) : aucun mot coupé à 320 px. Pour un tableau de peu de colonnes.
   */
  stackOnNarrow?: boolean;
}

/** Tableau de données : légende, en-têtes de colonnes et de lignes. */
export function DataTable({ caption, columns, rows, stackOnNarrow = false }: DataTableProps) {
  /** Nom de colonne repris devant la cellule (lignes empilées, en-tête textuel seulement). */
  const labelOf = (index: number) => {
    const header = columns[index + 1]?.header;
    return stackOnNarrow && typeof header === 'string' ? { 'data-label': header } : {};
  };
  return (
    <table className={styles['table']} {...(stackOnNarrow ? { 'data-stack': '' } : {})}>
      <caption>{caption}</caption>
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
