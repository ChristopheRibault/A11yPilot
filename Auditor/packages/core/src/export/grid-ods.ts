import { readFileSync } from 'node:fs';
import { GRID_MAX_PAGES, type Grid, type GridPage } from './grid.ts';
import { readZip, writeZip } from './zip.ts';

// Remplissage du modèle officiel (spec 5.7, §4 et §7) : cellules ciblées, le reste intact.
// Le modèle est figé (empreinte vérifiée par test) : son XML est modifié comme du texte, chaque
// cellule visée étant contrôlée avant d'être écrite.

/** Le modèle n'a pas la structure attendue : jamais de grille fausse. */
export class GridTemplateError extends Error {
  override name = 'GridTemplateError';
}

/** Modèle officiel embarqué (`data/rgaa-4.1.2/grille.ods`), non modifié. */
export function loadGridTemplate(): Uint8Array {
  return new Uint8Array(readFileSync(new URL('./data/rgaa-4.1.2/grille.ods', import.meta.url)));
}

/** Première ligne des critères dans une feuille de page, des pages dans « Échantillon ». */
const FIRST_CRITERION_ROW = 4;
const FIRST_SAMPLE_ROW = 9;
const CRITERION_COUNT = 106;
const UNUSED_TITLE = 'Feuille inutilisée';
/** Liste de valeurs C, NC, NA, NT du modèle. */
const STATUS_VALIDATION = 'val1';

/** Ce qu'on fait d'une cellule, après avoir vérifié son contenu d'origine. */
interface CellEdit {
  /** Texte attendu dans le modèle ; absent : non contrôlé. */
  expected?: string;
  /** Liste de valeurs attendue. */
  validation?: string;
  action: { kind: 'keep' } | { kind: 'write'; text: string } | { kind: 'forget-result' };
}

/** Modifications d'une feuille, par ligne (à partir de 1) puis par colonne (A, B…). */
type SheetEdits = Map<number, Map<string, CellEdit>>;

const ATTRIBUTES = String.raw`((?:[^>"]|"[^"]*")*?)`;
const ROW = new RegExp(
  String.raw`(<table:table-row\b${ATTRIBUTES}>)([\s\S]*?)(</table:table-row>)`,
  'g',
);
const CELL = new RegExp(
  String.raw`<table:((?:covered-)?table-cell)\b${ATTRIBUTES}(?:/>|>([\s\S]*?)</table:(?:covered-)?table-cell>)`,
  'g',
);
/** Type et valeur enregistrés d'une cellule. */
const VALUE_ATTRIBUTES =
  / (?:office:(?:[a-z]+-)?value|office:value-type|calcext:value-type)="[^"]*"/g;
const COLUMNS_REPEATED = / table:number-columns-repeated="(\d+)"/;
const ROWS_REPEATED = / table:number-rows-repeated="(\d+)"/;

const escapeXml = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');

const unescapeXml = (text: string): string =>
  text
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');

/** Une suite d'espaces est réduite à une seule par le format : les autres s'écrivent `text:s`. */
function paragraph(line: string): string {
  const content = escapeXml(line)
    .replaceAll(/^ +| {2,}/g, (spaces, offset: number) =>
      offset === 0
        ? `<text:s text:c="${spaces.length}"/>`
        : ` <text:s text:c="${spaces.length - 1}"/>`,
    )
    .replaceAll('\t', '<text:tab/>');
  return `<text:p>${content}</text:p>`;
}

/** Texte → paragraphes ; caractères interdits en XML retirés. */
function paragraphs(text: string): string {
  return text
    .replaceAll(/\r\n?/g, '\n')
    .replaceAll(/[^\t\n\u{20}-\u{d7ff}\u{e000}-\u{fffd}\u{10000}-\u{10ffff}]/gu, '')
    .split('\n')
    .map((line) => paragraph(line))
    .join('');
}

const textOf = (content: string): string => unescapeXml(content.replaceAll(/<[^>]+>/g, ''));

/** Lettre d'une colonne : 0 → A. Seules les premières colonnes sont modifiées. */
const columnName = (index: number): string => String.fromCodePoint(65 + index);

function editedCell(
  cell: { tag: string; attributes: string; content: string },
  edit: CellEdit,
  address: string,
): string {
  const { tag, attributes, content } = cell;
  const text = textOf(content);
  if (edit.expected !== undefined && text !== edit.expected) {
    throw new GridTemplateError(
      `Modèle de grille inattendu : ${address} contient « ${text} » au lieu de « ${edit.expected} ».`,
    );
  }
  if (
    edit.validation !== undefined &&
    !attributes.includes(` table:content-validation-name="${edit.validation}"`)
  ) {
    throw new GridTemplateError(`Modèle de grille inattendu : ${address} sans liste de valeurs.`);
  }
  const { action } = edit;
  if (action.kind === 'keep') return `<table:${tag}${attributes}>${content}</table:${tag}>`;
  const bare = attributes.replaceAll(VALUE_ATTRIBUTES, '');
  if (action.kind === 'forget-result' || action.text === '') return `<table:${tag}${bare}/>`;
  return (
    `<table:${tag}${bare} office:value-type="string" calcext:value-type="string">` +
    `${paragraphs(action.text)}</table:${tag}>`
  );
}

/** Modifie les cellules d'une ligne ; une cellule répétée est séparée si une de ses colonnes change. */
function editRow(content: string, edits: ReadonlyMap<string, CellEdit>, addressOf: AddressOf) {
  const done = new Set<string>();
  let column = 0;
  const edited = content.replaceAll(
    CELL,
    (source: string, tag: string, attributes: string, inner: string | undefined) => {
      const first = column;
      const repeated = Number(COLUMNS_REPEATED.exec(attributes)?.[1] ?? 1);
      column += repeated;
      const touched = [...edits.keys()].some((name) => {
        const index = (name.codePointAt(0) ?? 0) - 65;
        return index >= first && index < column;
      });
      if (!touched) return source;
      const cell = {
        tag,
        attributes: attributes.replace(COLUMNS_REPEATED, ''),
        content: inner ?? '',
      };
      return Array.from({ length: repeated }, (_, offset) => {
        const name = columnName(first + offset);
        const edit = edits.get(name) ?? { action: { kind: 'keep' } };
        done.add(name);
        return editedCell(cell, edit, addressOf(name));
      }).join('');
    },
  );
  for (const name of edits.keys()) {
    if (!done.has(name)) {
      throw new GridTemplateError(`Modèle de grille inattendu : ${addressOf(name)} absente.`);
    }
  }
  return edited;
}

type AddressOf = (column: string) => string;

/** Remplace le contenu d'une feuille ; feuille absente : erreur. */
function replaceSheet(xml: string, name: string, edit: (sheet: string) => string): string {
  const start = xml.indexOf(`<table:table table:name="${escapeXml(name)}"`);
  const end = start === -1 ? -1 : xml.indexOf('</table:table>', start);
  if (end === -1) {
    throw new GridTemplateError(`Modèle de grille inattendu : feuille « ${name} » absente.`);
  }
  return xml.slice(0, start) + edit(xml.slice(start, end)) + xml.slice(end);
}

function editSheet(xml: string, name: string, edits: SheetEdits): string {
  return replaceSheet(xml, name, (sheet) => {
    const remaining = new Set(edits.keys());
    let row = 0;
    const edited = sheet.replaceAll(
      ROW,
      (source: string, open: string, attributes: string, content: string, close: string) => {
        const current = row + 1;
        row += Number(ROWS_REPEATED.exec(attributes)?.[1] ?? 1);
        const cells = edits.get(current);
        // Une ligne répétée n'est jamais visée : elle resterait dans `remaining`.
        if (cells === undefined || row !== current) return source;
        remaining.delete(current);
        return open + editRow(content, cells, (column) => `${name}.${column}${current}`) + close;
      },
    );
    if (remaining.size > 0) {
      throw new GridTemplateError(
        `Modèle de grille inattendu : feuille « ${name} », ligne ${[...remaining].join(', ')} absente.`,
      );
    }
    return edited;
  });
}

/**
 * Retire le résultat enregistré de toutes les formules d'une feuille (spec 5.7, §4.3) : il date du
 * modèle vierge, et le tableur doit le recalculer.
 */
const forgetResults = (xml: string, name: string): string =>
  replaceSheet(xml, name, (sheet) =>
    sheet.replaceAll(CELL, (source: string, tag: string, attributes: string) =>
      attributes.includes(' table:formula="')
        ? `<table:${tag}${attributes.replaceAll(VALUE_ATTRIBUTES, '')}/>`
        : source,
    ),
  );

const write = (text: string, expected?: string): CellEdit => ({
  ...(expected === undefined ? {} : { expected }),
  action: { kind: 'write', text },
});

const sheetNameOf = (index: number): string => `P${String(index + 1).padStart(2, '0')}`;

/** Feuille « Échantillon » (spec 5.7, §4.1). */
function sampleEdits(grid: Grid): SheetEdits {
  const edits: SheetEdits = new Map([
    [3, new Map([['B', write(grid.date, 'jj/mm/aaaa')]])],
    [4, new Map([['B', write(grid.auditor, 'Prénom Nom ')]])],
    [5, new Map([['B', write(grid.context, 'Visite initiale')]])],
    [6, new Map([['B', write(grid.site, 'Nom du site')]])],
  ]);
  for (let index = 0; index < GRID_MAX_PAGES; index++) {
    const page = grid.pages[index];
    const label = sheetNameOf(index);
    edits.set(
      FIRST_SAMPLE_ROW + index,
      new Map([
        ['A', write(page === undefined ? '' : label, label)],
        ['B', write(page?.title ?? UNUSED_TITLE)],
        ['C', write(page?.url ?? '')],
      ]),
    );
  }
  return edits;
}

/** Feuille d'une page (spec 5.7, §4.2) ; `undefined` : feuille inutilisée, tout en NA. */
function pageEdits(page: GridPage | undefined, criteria: readonly string[]): SheetEdits {
  const edits: SheetEdits = new Map([
    // Titre calculé à partir de « Échantillon ».
    [2, new Map([['A', { action: { kind: 'forget-result' } }]])],
  ]);
  criteria.forEach((criterion, index) => {
    const row = page?.criteria[index];
    edits.set(
      FIRST_CRITERION_ROW + index,
      new Map<string, CellEdit>([
        ['B', { expected: criterion, action: { kind: 'keep' } }],
        ['D', { ...write(row?.status ?? 'NA', 'NT'), validation: STATUS_VALIDATION }],
        ['F', write(row?.changes ?? '', '')],
      ]),
    );
  });
  return edits;
}

/** Critères de la grille, les mêmes sur chaque page. */
function criteriaOf(grid: Grid): string[] {
  const criteria = grid.pages[0]?.criteria.map((row) => row.criterion) ?? [];
  const same = grid.pages.every(
    (page) => page.criteria.map((row) => row.criterion).join() === criteria.join(),
  );
  if (criteria.length !== CRITERION_COUNT || !same || grid.pages.length > GRID_MAX_PAGES) {
    throw new RangeError(
      `Grille invalide : de 1 à ${GRID_MAX_PAGES} pages de ${CRITERION_COUNT} critères attendues.`,
    );
  }
  return criteria;
}

function fillContent(content: string, grid: Grid): string {
  const criteria = criteriaOf(grid);
  let xml = editSheet(content, 'Échantillon', sampleEdits(grid));
  for (let index = 0; index < GRID_MAX_PAGES; index++) {
    xml = editSheet(xml, sheetNameOf(index), pageEdits(grid.pages[index], criteria));
  }
  for (const name of ["Mode_d'emploi", 'Synthèse', 'BaseDeCalcul']) xml = forgetResults(xml, name);
  return xml;
}

/** Grille remplie (fichier ODS). `template` : modèle embarqué par défaut. */
export function gridToOds(
  grid: Grid,
  template: Uint8Array = loadGridTemplate(),
): Uint8Array<ArrayBuffer> {
  const entries = readZip(template);
  const content = entries.find((entry) => entry.name === 'content.xml');
  if (content === undefined) {
    throw new GridTemplateError('Modèle de grille inattendu : content.xml absent.');
  }
  const filled = new TextEncoder().encode(
    fillContent(new TextDecoder().decode(content.data), grid),
  );
  return writeZip(entries.map((entry) => (entry === content ? { ...entry, data: filled } : entry)));
}
