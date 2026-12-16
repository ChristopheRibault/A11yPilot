import {
  EMPTY_STATEMENT_FIELDS,
  StatementConflictError,
  buildStatement,
  checkStatementFields,
  formatCalendarDay,
  missingStatementFields,
  statementAuditFrom,
  statementToHtml,
  type AuditReport,
  type ListField,
  type Statement,
  type StatementAudit,
  type StatementAuditResult,
  type StatementField,
  type StatementFields,
} from '@allytandem/core/store';
import type { ServiceContext } from '../context.ts';
import type { FieldError } from './audit-form.ts';
import { AuditNotFoundError } from './audits.ts';
import { guardedState } from './finish.ts';
import { auditTitle } from './format.ts';
import { sampleWarning } from './report.ts';
import { reviewPaths } from './review-paths.ts';

// Déclaration d'accessibilité (spec 5.6) : saisie, aperçu, fichier. Ni Next ni React (spec 5.1, §4).

/** Identifiant et nom de chaque champ du formulaire. */
export const STATEMENT_FIELD_IDS: Readonly<Record<StatementField, string>> = {
  organisation: 'organisme',
  siteName: 'site-nom',
  siteUrl: 'site-adresse',
  strategyUrl: 'schema-adresse',
  achievementsUrl: 'bilan-adresse',
  actionPlanUrl: 'plan-action-adresse',
  auditedBy: 'audit-realise',
  auditCompany: 'audit-entite',
  establishedOn: 'date-etablissement',
  updatedOn: 'date-mise-a-jour',
  disproportionateBurden: 'derogations',
  outOfScope: 'contenus-exemptes',
  technologies: 'technologies',
  testEnvironments: 'environnements',
  tools: 'outils',
  contactEmail: 'contact-courriel',
  contactFormUrl: 'contact-formulaire',
};

export const STATEMENT_FILE_NAME = 'declaration-accessibilite.html';

/** Saisies telles qu'envoyées : listes en texte, un élément par ligne ; `auditedBy` : `interne`, `externe` ou vide. */
export type StatementFormFields = Record<StatementField, string> & { revision: number };

export type StatementFormResult =
  { ok: true; fields: StatementFields } | { ok: false; errors: FieldError[] };

export interface StatementForm {
  /** Titre de l'audit. */
  title: string;
  fields: StatementFormFields;
  /** D'où viennent les valeurs affichées au premier passage ; `null` : saisie déjà enregistrée. */
  sourceNote: string | null;
  /** Déclaration impossible pour l'instant : le formulaire n'est pas affiché. */
  unavailable: string | null;
}

export interface StatementScreen {
  title: string;
  /** Pourquoi la déclaration est indisponible ; `null` quand elle est affichée. */
  unavailable: string | null;
  statement: Statement | null;
  /** Champs obligatoires vides, avec un lien vers chacun dans le formulaire. */
  missing: { label: string; href: string }[];
  /** Critères non conformes sans description, page non auditable. */
  warnings: string[];
  /** Rappel des 3 ans ; `null` sans date d'établissement. */
  validityNote: string | null;
  /** Fichier prêt : aucun champ obligatoire ne manque. */
  downloadable: boolean;
}

export type StatementSaveResult =
  { ok: true } | { ok: false; errors: FieldError[]; conflict: boolean };

const LIST_FIELDS: ReadonlySet<StatementField> = new Set<ListField>([
  'disproportionateBurden',
  'outOfScope',
  'technologies',
  'testEnvironments',
  'tools',
]);

const FIELDS = Object.keys(STATEMENT_FIELD_IDS) as StatementField[];

/** Valeurs de `audit-realise` dans le formulaire. */
export const AUDITED_BY_VALUES = { internal: 'interne', external: 'externe' } as const;

function textOf(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

export function readStatementForm(formData: FormData): StatementFormFields {
  const entries = FIELDS.map((field) => [field, textOf(formData, STATEMENT_FIELD_IDS[field])]);
  const revision = textOf(formData, 'revision');
  return {
    ...(Object.fromEntries(entries) as Record<StatementField, string>),
    revision: /^\d{1,9}$/.test(revision) ? Number(revision) : 0,
  };
}

/** Un élément par ligne ; lignes vides ignorées. */
const linesOf = (value: string): string[] =>
  value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');

function auditedByOf(value: string): StatementFields['auditedBy'] {
  if (value === AUDITED_BY_VALUES.internal) return 'internal';
  return value === AUDITED_BY_VALUES.external ? 'external' : null;
}

/** Valeurs fausses refusées ; champs vides acceptés. */
export function parseStatementForm(form: StatementFormFields): StatementFormResult {
  const fields = Object.fromEntries(
    FIELDS.map((field) => [
      field,
      LIST_FIELDS.has(field) ? linesOf(form[field]) : form[field].trim(),
    ]),
  ) as unknown as StatementFields;
  fields.auditedBy = auditedByOf(form.auditedBy);
  const errors = checkStatementFields(fields).map(({ field, message }) => ({
    fieldId: STATEMENT_FIELD_IDS[field],
    message,
  }));
  return errors.length > 0 ? { ok: false, errors } : { ok: true, fields };
}

/** Saisie enregistrée, telle que le formulaire l'affiche. */
function formFrom(fields: StatementFields, revision: number): StatementFormFields {
  const entries = FIELDS.map((field) => {
    const value = fields[field];
    return [field, Array.isArray(value) ? value.join('\n') : (value ?? '')];
  });
  return {
    ...(Object.fromEntries(entries) as Record<StatementField, string>),
    auditedBy: fields.auditedBy === null ? '' : AUDITED_BY_VALUES[fields.auditedBy],
    revision,
  };
}

const UNAVAILABLE: Readonly<
  Record<Extract<StatementAuditResult, { ok: false }>['reason'], string>
> = {
  not_finished: 'La déclaration se prépare à partir d’un audit terminé. Celui-ci est en relecture.',
  incomplete: 'Des critères restent à décider : reprenez la relecture, puis terminez l’audit.',
  not_applicable:
    'Tous les critères sont non applicables : sans taux de conformité, pas de déclaration.',
};

/** Rapport d'un audit qui a des résultats ; sinon `AuditNotFoundError`. */
function reportOf(ctx: ServiceContext, auditId: string): AuditReport {
  const report = ctx.repository.getAuditReport(auditId);
  if (report === null || (report.status !== 'review' && report.status !== 'done')) {
    throw new AuditNotFoundError(auditId);
  }
  return report;
}

/** Page d'accueil de l'échantillon ; à défaut, racine du site de la première page auditée. */
function suggestedSiteUrl(report: AuditReport): string {
  const audited = report.pages.filter((page) => page.audited);
  const home = audited.find((page) => page.planned.type === 'accueil');
  if (home !== undefined) return home.finalUrl;
  const [first] = audited;
  return first === undefined ? '' : new URL('/', first.finalUrl).href;
}

/** Jour de fin d'audit dans le fuseau, `AAAA-MM-JJ` (format suédois). */
function finishedDay(report: AuditReport, timeZone: string): string {
  return report.finishedAt === null
    ? ''
    : new Intl.DateTimeFormat('sv-SE', { timeZone }).format(new Date(report.finishedAt));
}

const TOOL_NAME = 'AllyTandem';
/** Noms de l'outil jusqu'au 16 décembre 2026 : encore présents dans des saisies enregistrées. */
const FORMER_TOOL_NAMES = ['A11Y Auditor', 'A11yPilot'];

/** Saisie du même site sauf les dates, ou propositions tirées de l'audit (spec 5.6, §5.1, §10.2). */
function suggestedForm(
  ctx: ServiceContext,
  report: AuditReport,
): Pick<StatementForm, 'fields' | 'sourceNote'> {
  const siteUrl = suggestedSiteUrl(report);
  const establishedOn = finishedDay(report, ctx.timeZone);
  const tool = `${TOOL_NAME} ${report.engine.version}`;
  const previous = ctx.repository.findStatementForSite(siteUrl);
  if (previous === null) {
    return {
      fields: formFrom({ ...EMPTY_STATEMENT_FIELDS, siteUrl, establishedOn, tools: [tool] }, 0),
      sourceNote:
        'Adresse, date et outil sont proposés d’après l’audit : vérifiez-les avant d’enregistrer.',
    };
  }
  const tools = previous.fields.tools.map((line) =>
    [TOOL_NAME, ...FORMER_TOOL_NAMES].some((name) => line.startsWith(`${name} `)) ? tool : line,
  );
  return {
    fields: formFrom({ ...previous.fields, establishedOn, updatedOn: '', tools }, 0),
    sourceNote:
      'Saisie reprise de la dernière déclaration de ce site, sauf les dates : vérifiez-la avant d’enregistrer.',
  };
}

/** Saisie enregistrée, sinon celle du même site, sinon des propositions. Audit inconnu : `AuditNotFoundError`. */
export function getStatementForm(ctx: ServiceContext, auditId: string): StatementForm {
  const report = reportOf(ctx, auditId);
  const result = statementAuditFrom(report, ctx.referential);
  const stored = ctx.repository.getStatement(auditId);
  return {
    title: auditTitle(report.name, report.createdAt, ctx.timeZone),
    unavailable: result.ok ? null : UNAVAILABLE[result.reason],
    ...(stored === null
      ? suggestedForm(ctx, report)
      : { fields: formFrom(stored.fields, stored.revision), sourceNote: null }),
  };
}

/** Même jour, 3 ans plus tard (28 février pour un 29 février). */
function threeYearsLater(day: string): string {
  const year = Number(day.slice(0, 4)) + 3;
  return `${year}${day.slice(4).replace('-02-29', '-02-28')}`;
}

function validityNote({ establishedOn, updatedOn }: StatementFields): string | null {
  const from = updatedOn === '' ? establishedOn : updatedOn;
  if (from === '') return null;
  return `Déclaration à mettre à jour au plus tard le ${formatCalendarDay(threeYearsLater(from))}, après une refonte du site, ou dans les 18 mois qui suivent une nouvelle version du RGAA.`;
}

/** Ce que l'auditeur devrait savoir avant de transmettre le brouillon. */
function warningsOf(report: AuditReport, audit: StatementAudit): string[] {
  const bare = audit.failures.filter((failure) => failure.descriptions.length === 0).length;
  const warnings: string[] = [];
  if (bare > 0) {
    const subject =
      bare === 1
        ? '1 critère non conforme n’a pas de description'
        : `${bare} critères non conformes n’ont pas de description`;
    warnings.push(`${subject} : la déclaration n’en donne que l’intitulé.`);
  }
  const sample = sampleWarning(
    report,
    'Elle n’est pas listée dans la déclaration.',
    'Elles ne sont pas listées dans la déclaration.',
  );
  if (sample !== null) warnings.push(sample);
  return warnings;
}

/** Audit inconnu ou sans résultats : `AuditNotFoundError`. */
export function getStatementScreen(ctx: ServiceContext, auditId: string): StatementScreen {
  const report = reportOf(ctx, auditId);
  const title = auditTitle(report.name, report.createdAt, ctx.timeZone);
  const result = statementAuditFrom(report, ctx.referential);
  if (!result.ok) {
    return {
      title,
      unavailable: UNAVAILABLE[result.reason],
      statement: null,
      missing: [],
      warnings: [],
      validityNote: null,
      downloadable: false,
    };
  }
  const fields = ctx.repository.getStatement(auditId)?.fields ?? EMPTY_STATEMENT_FIELDS;
  const missing = missingStatementFields(fields);
  return {
    title,
    unavailable: null,
    statement: buildStatement(fields, result.audit),
    missing: missing.map(({ field, label }) => ({
      label,
      href: `${reviewPaths.editStatement(auditId)}#${STATEMENT_FIELD_IDS[field]}`,
    })),
    warnings: warningsOf(report, result.audit),
    validityNote: validityNote(fields),
    downloadable: missing.length === 0,
  };
}

/** Audit non terminé : `AuditActionError`. */
export function saveStatementForm(
  ctx: ServiceContext,
  auditId: string,
  form: StatementFormFields,
): StatementSaveResult {
  const parsed = parseStatementForm(form);
  if (!parsed.ok) return { ...parsed, conflict: false };
  try {
    guardedState(auditId, 'Cet audit n’est pas terminé.', () =>
      ctx.repository.saveStatement({ auditId, revision: form.revision, fields: parsed.fields }),
    );
  } catch (error) {
    if (error instanceof StatementConflictError) return { ok: false, errors: [], conflict: true };
    throw error;
  }
  return { ok: true };
}

/** Page HTML à télécharger ; `null` si elle est indisponible ou incomplète. */
export function getStatementFile(ctx: ServiceContext, auditId: string): string | null {
  const { statement, downloadable } = getStatementScreen(ctx, auditId);
  return statement === null || !downloadable ? null : statementToHtml(statement);
}
