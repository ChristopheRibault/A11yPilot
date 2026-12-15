import { z } from 'zod';

// Saisie de la déclaration d'accessibilité (spec 5.6, §3 et §10.2).

/** Ce que l'auditeur saisit ; un champ vide n'est pas rempli. */
export interface StatementFields {
  organisation: string;
  siteName: string;
  siteUrl: string;
  /** Schéma pluriannuel, bilan des actions, plan d'action : adresses facultatives. */
  strategyUrl: string;
  achievementsUrl: string;
  actionPlanUrl: string;
  /** Audit réalisé en interne ou par une autre entité, nommée par `auditCompany` ; `null` : non précisé. */
  auditedBy: 'internal' | 'external' | null;
  auditCompany: string;
  /** Dates du calendrier, `AAAA-MM-JJ`. */
  establishedOn: string;
  updatedOn: string;
  disproportionateBurden: string[];
  outOfScope: string[];
  technologies: string[];
  testEnvironments: string[];
  tools: string[];
  contactEmail: string;
  contactFormUrl: string;
}

export type StatementField = keyof StatementFields;

/** Champs en liste : un élément par ligne du formulaire. */
export type ListField =
  'disproportionateBurden' | 'outOfScope' | 'technologies' | 'testEnvironments' | 'tools';

export const EMPTY_STATEMENT_FIELDS: Readonly<StatementFields> = {
  organisation: '',
  siteName: '',
  siteUrl: '',
  strategyUrl: '',
  achievementsUrl: '',
  actionPlanUrl: '',
  auditedBy: null,
  auditCompany: '',
  establishedOn: '',
  updatedOn: '',
  disproportionateBurden: [],
  outOfScope: [],
  technologies: [],
  testEnvironments: [],
  tools: [],
  contactEmail: '',
  contactFormUrl: '',
};

/** Caractères au plus d'un texte, d'une adresse, d'un élément de liste ; éléments au plus d'une liste. */
export const STATEMENT_LIMITS = { text: 200, url: 2000, item: 500, items: 50 } as const;

/** Valeur refusée à l'enregistrement. */
export interface StatementFieldIssue {
  field: StatementField;
  message: string;
}

/** Champ obligatoire vide : `label` complète « [À compléter : … ] ». */
export interface MissingStatementField {
  field: StatementField;
  label: string;
}

/** Forme de la saisie relue de la base ; les valeurs sont contrôlées à l'enregistrement. */
export const statementFieldsSchema = z.strictObject({
  organisation: z.string(),
  siteName: z.string(),
  siteUrl: z.string(),
  strategyUrl: z.string(),
  achievementsUrl: z.string(),
  actionPlanUrl: z.string(),
  auditedBy: z.enum(['internal', 'external']).nullable(),
  auditCompany: z.string(),
  establishedOn: z.string(),
  updatedOn: z.string(),
  disproportionateBurden: z.array(z.string()),
  outOfScope: z.array(z.string()),
  technologies: z.array(z.string()),
  testEnvironments: z.array(z.string()),
  tools: z.array(z.string()),
  contactEmail: z.string(),
  contactFormUrl: z.string(),
}) satisfies z.ZodType<StatementFields>;

/** Adresse web (`http`, `https`) : la seule qui devienne un lien dans la déclaration. */
export function isWebUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { protocol } = new URL(value);
  return protocol === 'https:' || protocol === 'http:';
}

/** Adresse électronique simple : rien qui ait un sens particulier dans un lien `mailto:`. */
export const isEmail = (value: string): boolean =>
  /^[\w.+-]+@[a-z\d-]+(?:\.[a-z\d-]+)+$/i.test(value);

/** Date réelle du calendrier, écrite `AAAA-MM-JJ`. */
function isCalendarDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** Message d'erreur d'une valeur non vide ; `null` si elle est bonne. */
type Check = (value: string) => string | null;

const shorterThan =
  (max: number): Check =>
  (value) =>
    value.length > max ? `${max} caractères au plus.` : null;

const checkText = shorterThan(STATEMENT_LIMITS.text);

const checkUrl: Check = (value) =>
  isWebUrl(value)
    ? shorterThan(STATEMENT_LIMITS.url)(value)
    : 'Adresse invalide : saisissez une adresse complète, commençant par https:// ou http://.';

const checkEmail: Check = (value) =>
  isEmail(value)
    ? checkText(value)
    : 'Adresse électronique invalide : saisissez une adresse comme nom@exemple.fr.';

const checkDay: Check = (value) => (isCalendarDay(value) ? null : 'Date invalide.');

function checkItems(items: readonly string[]): string | null {
  if (items.length > STATEMENT_LIMITS.items) return `${STATEMENT_LIMITS.items} lignes au plus.`;
  const index = items.findIndex((item) => item.length > STATEMENT_LIMITS.item);
  return index === -1 ? null : `Ligne ${index + 1} : ${STATEMENT_LIMITS.item} caractères au plus.`;
}

type TextField = Exclude<StatementField, ListField | 'auditedBy'>;

interface FieldRule {
  field: StatementField;
  message: (fields: StatementFields) => string | null;
}

const textRule = (field: TextField, check: Check): FieldRule => ({
  field,
  message: (fields) => (fields[field] === '' ? null : check(fields[field])),
});

const listRule = (field: ListField): FieldRule => ({
  field,
  message: (fields) => checkItems(fields[field]),
});

/** Date de mise à jour : valide, et pas avant l'établissement. */
function checkUpdate({ establishedOn, updatedOn }: StatementFields): string | null {
  if (updatedOn === '') return null;
  const message = checkDay(updatedOn);
  if (message !== null || !isCalendarDay(establishedOn) || updatedOn >= establishedOn) {
    return message;
  }
  return 'La date de mise à jour précède la date d’établissement.';
}

/** Dans l'ordre du formulaire. */
const RULES: readonly FieldRule[] = [
  textRule('organisation', checkText),
  textRule('siteName', checkText),
  textRule('siteUrl', checkUrl),
  textRule('strategyUrl', checkUrl),
  textRule('achievementsUrl', checkUrl),
  textRule('actionPlanUrl', checkUrl),
  textRule('auditCompany', checkText),
  textRule('establishedOn', checkDay),
  { field: 'updatedOn', message: checkUpdate },
  listRule('disproportionateBurden'),
  listRule('outOfScope'),
  listRule('technologies'),
  listRule('testEnvironments'),
  listRule('tools'),
  textRule('contactEmail', checkEmail),
  textRule('contactFormUrl', checkUrl),
];

/** Valeurs fausses, dans l'ordre du formulaire ; un champ vide est accepté (spec 5.6, §10.2). */
export const checkStatementFields = (fields: StatementFields): StatementFieldIssue[] =>
  RULES.flatMap(({ field, message: check }) => {
    const message = check(fields);
    return message === null ? [] : [{ field, message }];
  });

/** Champs obligatoires vides, dans l'ordre du formulaire (spec 5.6, §4, règle 3). */
export function missingStatementFields(fields: StatementFields): MissingStatementField[] {
  const blank = (value: string | readonly string[]) =>
    typeof value === 'string' ? value.trim() === '' : value.every((item) => item.trim() === '');
  const auditor = 'entité qui a réalisé l’audit';
  const rules: readonly (readonly [boolean, StatementField, string])[] = [
    [blank(fields.organisation), 'organisation', 'organisme'],
    [blank(fields.siteName), 'siteName', 'nom du site'],
    [blank(fields.siteUrl), 'siteUrl', 'adresse du site'],
    [fields.auditedBy === null, 'auditedBy', auditor],
    [fields.auditedBy === 'external' && blank(fields.auditCompany), 'auditCompany', auditor],
    [blank(fields.establishedOn), 'establishedOn', 'date d’établissement'],
    [blank(fields.technologies), 'technologies', 'technologies utilisées'],
    [blank(fields.testEnvironments), 'testEnvironments', 'environnement de test'],
    [blank(fields.contactEmail) && blank(fields.contactFormUrl), 'contactEmail', 'contact'],
  ];
  return rules.flatMap(([missing, field, label]) => (missing ? [{ field, label }] : []));
}
