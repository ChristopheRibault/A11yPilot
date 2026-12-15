import { readZip } from '../export/zip.ts';

// Lecture d'un classeur ODS dans les tests (spec 5.7, §8) : texte, formule et résultat enregistré.

export interface OdsCell {
  text: string;
  formula: string | null;
  /** Un résultat est enregistré avec la cellule (`office:value-type`). */
  hasValue: boolean;
  /** Le type de la valeur, `string` pour un texte. */
  valueType: string | null;
}

export interface OdsSheet {
  name: string;
  /** Cellule par adresse (« D4 ») ; absente ou vide : texte vide, sans formule. */
  cell(address: string): OdsCell;
  /** Toutes les cellules qui ont une formule, par adresse. */
  formulas(): Map<string, OdsCell>;
}

const ATTRIBUTES = String.raw`((?:[^>"]|"[^"]*")*?)`;
const ROW = new RegExp(
  String.raw`<table:table-row\b${ATTRIBUTES}(?:/>|>([\s\S]*?)</table:table-row>)`,
  'g',
);
const CELL = new RegExp(
  String.raw`<table:(?:covered-)?table-cell\b${ATTRIBUTES}(?:/>|>([\s\S]*?)</table:(?:covered-)?table-cell>)`,
  'g',
);
const EMPTY: OdsCell = { text: '', formula: null, hasValue: false, valueType: null };
/** Au-delà, les cellules répétées ne servent qu'à remplir la feuille. */
const MAX_REPEAT = 130;

const decode = (text: string): string =>
  text
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');

const attribute = (attributes: string, name: string): string | null => {
  const value = new RegExp(String.raw`(?:^|\s)${name}="([^"]*)"`).exec(attributes)?.[1];
  return value === undefined ? null : decode(value);
};

function textOf(content: string): string {
  const paragraphs = [...content.matchAll(/<text:p\b[^>]*?(?:\/>|>([\s\S]*?)<\/text:p>)/g)];
  return paragraphs
    .map(([, inner]) =>
      decode(
        (inner ?? '')
          // Un tableur réduit une suite d'espaces à une seule : les autres sont des `text:s`.
          .replaceAll(/[ \t\n]+/g, ' ')
          .replaceAll(/<text:s(?: text:c="(\d+)")?\s*\/>/g, (_, count: string | undefined) =>
            ' '.repeat(Number(count ?? 1)),
          )
          .replaceAll(/<[^>]+>/g, ''),
      ),
    )
    .join('\n');
}

/** Lettres d'une colonne : 0 → A, 27 → AB. */
const columnName = (index: number): string =>
  (index >= 26 ? columnName(Math.floor(index / 26) - 1) : '') +
  String.fromCodePoint(65 + (index % 26));

function parseSheet(name: string, xml: string): OdsSheet {
  const cells = new Map<string, OdsCell>();
  let row = 0;
  for (const [, rowAttributes = '', rowContent = ''] of xml.matchAll(ROW)) {
    row++;
    let column = 0;
    for (const [, attributes = '', content = ''] of rowContent.matchAll(CELL)) {
      const valueType = attribute(attributes, 'office:value-type');
      const cell: OdsCell = {
        text: textOf(content),
        formula: attribute(attributes, 'table:formula'),
        hasValue: valueType !== null,
        valueType,
      };
      const repeated = Number(attribute(attributes, 'table:number-columns-repeated') ?? 1);
      if (cell.text !== '' || cell.formula !== null) {
        for (let i = 0; i < Math.min(repeated, MAX_REPEAT); i++) {
          cells.set(`${columnName(column + i)}${row}`, cell);
        }
      }
      column += repeated;
    }
    row += Number(attribute(rowAttributes, 'table:number-rows-repeated') ?? 1) - 1;
  }
  return {
    name,
    cell: (address) => cells.get(address) ?? EMPTY,
    formulas: () => new Map([...cells].filter(([, cell]) => cell.formula !== null)),
  };
}

/** Feuilles d'un classeur ODS, par nom, dans l'ordre du fichier. */
export function readOds(file: Uint8Array): Map<string, OdsSheet> {
  const content = readZip(file).find((entry) => entry.name === 'content.xml');
  if (content === undefined) throw new Error('content.xml absent du classeur');
  const xml = new TextDecoder('utf-8', { fatal: true }).decode(content.data);
  const sheets = new Map<string, OdsSheet>();
  const pattern = new RegExp(String.raw`<table:table\b${ATTRIBUTES}>([\s\S]*?)</table:table>`, 'g');
  for (const [, attributes = '', inner = ''] of xml.matchAll(pattern)) {
    const name = attribute(attributes, 'table:name') ?? '';
    sheets.set(name, parseSheet(name, inner));
  }
  return sheets;
}

/** Feuille d'un classeur ; absente : erreur. */
export function sheetOf(sheets: ReadonlyMap<string, OdsSheet>, name: string): OdsSheet {
  const sheet = sheets.get(name);
  if (sheet === undefined) throw new Error(`Feuille absente : ${name}`);
  return sheet;
}
