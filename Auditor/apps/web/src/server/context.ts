import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  ATTACHMENTS_DIRECTORY,
  AUDIT_DATABASE_FILE,
  engine,
  loadRgaaReferential,
  openSqliteAuditRepository,
  StoreOpenError,
  StoreVersionError,
  createDirectoryArtifactStore,
  type ArtifactStore,
  type AuditRepository,
  type RgaaReferential,
} from '@a11y-auditor/core/store';
import { createAttachmentFiles, type AttachmentFiles } from './services/attachment-files.ts';
import { createProcessJobRunner, type JobRunner } from './jobs/job-runner.ts';

/** Dépendances des services (spec 5.1, §4 ; 5.2, §7) : construites ici, seul endroit qui lit l'environnement. */
export interface ServiceContext {
  repository: AuditRepository;
  referential: RgaaReferential;
  /** Fuseau des dates affichées (IANA, ex. `Europe/Paris`). */
  timeZone: string;
  /** Moteur de l'application : enregistré avec les brouillons. */
  engine: { name: string; version: string };
  jobRunner: JobRunner;
  /** Identifiant d'un nouvel audit (UUID). */
  newId: () => string;
  /** Un fournisseur d'IA est-il configuré (case « Ne pas utiliser l'IA » proposée) ? */
  aiAvailable: boolean;
  /** Entrepôt des preuves de l'outil d'un audit (`<A11Y_DATA_DIR>/artifacts/<id>`, spec 5.4, §2). */
  artifactsFor: (auditId: string) => ArtifactStore;
  /** Images de l'auditeur (`<A11Y_DATA_DIR>/attachments`, spec 5.4, §6.3). */
  attachmentFiles: AttachmentFiles;
}

/** État des données (spec 5.1, §5) : chaque cas a son écran. */
export type DataState =
  | { kind: 'ready'; context: ServiceContext }
  | { kind: 'not-configured' }
  | { kind: 'no-database'; dataDir: string }
  | { kind: 'error'; cause: DataErrorCause; message: string };

/**
 * Base inutilisable (spec UI.9, §3.3) : plus récente que l'outil, fichier illisible, ou audit corrompu
 * (constaté à la lecture).
 */
export type DataErrorCause = 'version' | 'unreadable' | 'corrupt';

export type DataEnv = Readonly<Record<string, string | undefined>>;

export interface ResolveOptions {
  /** Ouverture du dépôt (tests). Défaut : `openSqliteAuditRepository`. */
  open?: (file: string) => AuditRepository;
  /** Défaut : fuseau du système. */
  timeZone?: string;
  /** Défaut : processus de travail local (`createProcessJobRunner`). */
  jobRunner?: JobRunner;
  /** Défaut : `randomUUID`. */
  newId?: () => string;
  /** Crée le dossier et la base s'ils manquent (création d'un audit, spec 5.2, §6.1). */
  create?: boolean;
}

/** Valeur non vide d'une variable. */
const isSet = (env: DataEnv, name: string): boolean => (env[name]?.trim() ?? '') !== '';

/**
 * Un fournisseur d'IA est-il configuré ? Même règle que le moteur (`setupAi`) : `A11Y_LLM_PROVIDER`,
 * ou `ANTHROPIC_API_KEY` seule. Une configuration invalide est signalée au lancement.
 */
export function aiConfigured(env: DataEnv): boolean {
  return isSet(env, 'A11Y_LLM_PROVIDER') || isSet(env, 'ANTHROPIC_API_KEY');
}

/**
 * Lit `A11Y_DATA_DIR` et ouvre la base si elle existe. Sans `create`, ne crée jamais la base ;
 * avec `create`, crée le dossier et la base.
 */
export function resolveDataState(env: DataEnv, options: ResolveOptions = {}): DataState {
  const dataDir = env['A11Y_DATA_DIR']?.trim() ?? '';
  if (dataDir === '') return { kind: 'not-configured' };
  const file = join(dataDir, AUDIT_DATABASE_FILE);
  if (options.create === true) mkdirSync(dataDir, { recursive: true });
  else if (!existsSync(file)) return { kind: 'no-database', dataDir };
  const open = options.open ?? ((path: string) => openSqliteAuditRepository(path));
  try {
    return {
      kind: 'ready',
      context: {
        repository: open(file),
        referential: loadRgaaReferential('4.1.2'),
        timeZone: options.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
        engine,
        jobRunner: options.jobRunner ?? createProcessJobRunner({ logDir: join(dataDir, 'logs') }),
        newId: options.newId ?? randomUUID,
        aiAvailable: aiConfigured(env),
        artifactsFor: (auditId) =>
          createDirectoryArtifactStore(join(dataDir, 'artifacts', auditId)),
        attachmentFiles: createAttachmentFiles(join(dataDir, ATTACHMENTS_DIRECTORY)),
      },
    };
  } catch (error) {
    if (error instanceof StoreVersionError) {
      return { kind: 'error', cause: 'version', message: error.message };
    }
    if (error instanceof StoreOpenError) {
      return { kind: 'error', cause: 'unreadable', message: error.message };
    }
    throw error;
  }
}

let current: DataState | undefined;

/**
 * État des données du processus : une base ouverte est gardée d'une requête à l'autre ; les autres
 * états sont réévalués à chaque requête (une base créée entre-temps par la CLI est alors ouverte).
 * `create` : crée la base si elle manque (création d'un audit).
 */
export function getDataState(options: { create?: boolean } = {}): DataState {
  if (current?.kind === 'ready') return current;
  current = resolveDataState(process.env, options);
  return current;
}
