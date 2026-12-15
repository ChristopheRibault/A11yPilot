import { parseArgs } from 'node:util';

export interface AuditCommand {
  kind: 'audit';
  /** Adresses données en arguments (vide avec `--plan`). */
  urls: string[];
  /** Fichier du plan d'audit (`--plan`). */
  plan?: string;
  json: boolean;
  out?: string;
  /** `false` : `--no-ai`. */
  ai: boolean;
  /** `false` : `--no-cache`. */
  cache: boolean;
  /** Plafond de coût de l'IA, en dollars ; absent : calculé selon le nombre de pages. */
  aiBudgetUsd?: number;
  /** Dossier de données (`--data`) : base des audits et preuves (étape 4.3). */
  data?: string;
  /** Nom de l'audit enregistré (`--name`). */
  name?: string;
}

/** Grille officielle (ODS), rapport HTML. */
export type ExportFileKind = 'grille' | 'rapport';

const EXPORT_FILES: readonly ExportFileKind[] = ['grille', 'rapport'];

/** `a11y-audit export` (étape 5.7) : fichiers tirés d'un audit enregistré. */
export interface ExportCommand {
  kind: 'export';
  /** Absent : liste des audits. */
  auditId?: string;
  /** Fichiers demandés ; sans `--grille` ni `--rapport`, les deux. */
  files: ExportFileKind[];
  /** Dossier de destination ; absent : dossier courant. */
  out?: string;
  /** Dossier de données ; absent : `A11Y_DATA_DIR`. */
  data?: string;
}

export type CliCommand =
  AuditCommand | ExportCommand | { kind: 'help' } | { kind: 'usage-error'; message: string };

const OPTIONS = {
  json: { type: 'boolean' },
  out: { type: 'string' },
  help: { type: 'boolean', short: 'h' },
  'no-ai': { type: 'boolean' },
  'no-cache': { type: 'boolean' },
  'ai-budget': { type: 'string' },
  plan: { type: 'string' },
  data: { type: 'string' },
  name: { type: 'string' },
  grille: { type: 'boolean' },
  rapport: { type: 'boolean' },
} as const;

/** Options de `export` ; les autres sont celles de l'audit. */
const EXPORT_OPTIONS: ReadonlySet<string> = new Set(['grille', 'rapport', 'out', 'data']);

type Values = ReturnType<typeof parseArgs<{ options: typeof OPTIONS; strict: false }>>['values'];

/** Montant en dollars, positif ou nul, virgule ou point décimal ; sinon le message d'erreur. */
function parseBudget(value: string | boolean): number | string {
  // Mode non strict : `--ai-budget` sans valeur donne `true`.
  const raw = typeof value === 'string' ? value : '';
  if (!/^\d+(?:[.,]\d+)?$/.test(raw)) {
    return `--ai-budget : montant en dollars attendu (nombre positif ou nul), reçu « ${raw} ».`;
  }
  return Number(raw.replace(',', '.'));
}

/**
 * Arguments de la ligne de commande → commande à exécuter. Ne lève pas d'erreur :
 * un usage incorrect donne `usage-error` avec un message en français.
 */
export function parseCliArgs(argv: readonly string[]): CliCommand {
  // Mode non strict : les options inconnues sont relevées ici, pour un message en français.
  const { values, positionals, tokens } = parseArgs({
    args: [...argv],
    options: OPTIONS,
    allowPositionals: true,
    strict: false,
    tokens: true,
  });

  if (values['help'] === true) return { kind: 'help' };

  const unknown = tokens.find((token) => token.kind === 'option' && !(token.name in OPTIONS));
  if (unknown?.kind === 'option') {
    return { kind: 'usage-error', message: `Option inconnue : ${unknown.rawName}.` };
  }
  if (positionals[0] === 'export') {
    const refused = tokens.find(
      (token) => token.kind === 'option' && !EXPORT_OPTIONS.has(token.name),
    );
    return refused?.kind === 'option'
      ? { kind: 'usage-error', message: `${refused.rawName} ne s’applique pas à export.` }
      : parseExport(positionals.slice(1), values);
  }
  const exportOnly = EXPORT_FILES.find((kind) => values[kind] !== undefined);
  if (exportOnly !== undefined) {
    return { kind: 'usage-error', message: `--${exportOnly} ne s’applique qu’à export.` };
  }
  const pages = pagesOf(values['plan'], positionals);
  if ('message' in pages) return { kind: 'usage-error', message: pages.message };
  let command: AuditCommand = {
    kind: 'audit',
    ...pages,
    json: values['json'] === true,
    ai: values['no-ai'] !== true,
    cache: values['no-cache'] !== true,
  };
  const budget = values['ai-budget'];
  if (budget !== undefined) {
    const aiBudgetUsd = parseBudget(budget);
    if (typeof aiBudgetUsd === 'string') return { kind: 'usage-error', message: aiBudgetUsd };
    command = { ...command, aiBudgetUsd };
  }
  return withStorage(withOut(command, values), values);
}

/** `export [<identifiant>] [--grille] [--rapport] [--out <dossier>] [--data <dossier>]` (étape 5.7). */
function parseExport(ids: readonly string[], values: Values): CliCommand {
  const { out, data } = values;
  // Mode non strict : `--out` sans valeur donne `true`.
  if (out !== undefined && (typeof out !== 'string' || out === '')) {
    return { kind: 'usage-error', message: '--out : nom de dossier manquant.' };
  }
  if (data !== undefined && (typeof data !== 'string' || data === '')) {
    return { kind: 'usage-error', message: '--data : nom de dossier manquant.' };
  }
  const requested = EXPORT_FILES.filter((kind) => values[kind] !== undefined);
  const [auditId, ...others] = ids;
  if (others.length > 0) {
    return { kind: 'usage-error', message: 'Un seul identifiant d’audit attendu.' };
  }
  if (auditId === undefined && (out !== undefined || requested.length > 0)) {
    return {
      kind: 'usage-error',
      message: 'Identifiant d’audit manquant : a11y-audit export <identifiant>.',
    };
  }
  return {
    kind: 'export',
    files: requested.length === 0 ? [...EXPORT_FILES] : requested,
    ...(auditId === undefined ? {} : { auditId }),
    ...(out === undefined ? {} : { out }),
    ...(data === undefined ? {} : { data }),
  };
}

/** Adresses en arguments, ou fichier du plan ; jamais les deux. */
function pagesOf(
  plan: string | boolean | undefined,
  positionals: readonly string[],
): { urls: string[]; plan?: string } | { message: string } {
  if (plan === undefined) {
    if (positionals.length === 0) {
      return { message: 'URL manquante : a11y-audit <url> [<url>…] ou --plan <fichier.json>.' };
    }
    return { urls: [...positionals] };
  }
  // Mode non strict : `--plan` sans valeur donne `true`.
  if (typeof plan !== 'string' || plan === '')
    return { message: '--plan : nom de fichier manquant.' };
  if (positionals.length > 0) {
    return { message: '--plan ne se combine pas avec des adresses : donner l’un ou l’autre.' };
  }
  return { urls: [], plan };
}

/** `--data <dossier>` et `--name <texte>` (étape 4.3). */
function withStorage(command: CliCommand, values: Values): CliCommand {
  if (command.kind !== 'audit') return command;
  const { data, name } = values;
  let result: AuditCommand = command;
  if (data !== undefined) {
    // Mode non strict : `--data` sans valeur donne `true`.
    if (typeof data !== 'string' || data === '') {
      return { kind: 'usage-error', message: '--data : nom de dossier manquant.' };
    }
    result = { ...result, data };
  }
  if (name !== undefined) {
    if (typeof name !== 'string' || name.trim() === '') {
      return { kind: 'usage-error', message: '--name : nom de l’audit manquant.' };
    }
    result = { ...result, name };
  }
  return result;
}

function withOut(command: AuditCommand, values: Values): CliCommand {
  const out = values['out'];
  if (out === undefined) return command;
  // Mode non strict : `--out` sans valeur donne `true`.
  if (typeof out !== 'string' || out === '') {
    return { kind: 'usage-error', message: '--out : nom de dossier manquant.' };
  }
  return { ...command, out };
}
