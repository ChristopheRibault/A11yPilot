import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  ATTACHMENTS_DIRECTORY,
  AUDIT_DATABASE_FILE,
  AUDIT_STATUS_LABELS,
  createAttachmentFiles,
  gridFileOf,
  loadRgaaReferential,
  openSqliteAuditRepository,
  reportFileOf,
  type AuditRepository,
  type EngineEnv,
  type StoredAuditSummary,
} from '@a11y-auditor/core';
import type { ExportCommand, ExportFileKind } from './args.ts';
import { EXIT_CODE, type CliIo } from './cli.ts';
import { dataDirOf } from './storage.ts';

export interface ExportDeps {
  env: EngineEnv;
  /** Ouverture de la base ; défaut : `openSqliteAuditRepository`. */
  openRepository?: (file: string) => AuditRepository;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const errorCode = (error: unknown): unknown =>
  error instanceof Error && 'code' in error ? error.code : undefined;

/** Fuseau du système, comme l'application. */
const systemTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Erreur d'usage : message et renvoi à l'aide. */
function usage(io: CliIo, message: string): number {
  io.stderr(`${message}\nAide : a11y-audit --help\n`);
  return EXIT_CODE.usage;
}

function auditLine({ id, createdAt, status, name }: StoredAuditSummary): string {
  const date = new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'short',
    timeZone: systemTimeZone(),
  }).format(new Date(createdAt));
  return `${id}  ${date}  ${AUDIT_STATUS_LABELS[status].padEnd(12)}${name ?? '(sans nom)'}\n`;
}

interface OutputFile {
  name: string;
  data: Uint8Array;
  /** « Grille d’audit écrite ». */
  done: string;
}

/**
 * Écrit les fichiers sans jamais en remplacer un : si l'un d'eux existe, rien n'est écrit. Renvoie le
 * message d'erreur d'usage, sinon `null`.
 */
async function writeNewFiles(dir: string, files: readonly OutputFile[]): Promise<string | null> {
  const existing = (path: string) => `Fichier déjà présent, non remplacé : ${path}`;
  const present = files.map(({ name }) => join(dir, name)).find((path) => existsSync(path));
  if (present !== undefined) return existing(present);
  try {
    await mkdir(dir, { recursive: true });
  } catch (error) {
    // Le dossier, ou l'un de ses parents, est un fichier.
    if (errorCode(error) === 'EEXIST' || errorCode(error) === 'ENOTDIR') {
      return `Le chemin de sortie n'est pas un dossier : ${dir}`;
    }
    throw error;
  }
  for (const { name, data } of files) {
    const path = join(dir, name);
    try {
      // `wx` : refus aussi d'un fichier créé entre-temps.
      await writeFile(path, data, { flag: 'wx' });
    } catch (error) {
      if (errorCode(error) === 'EEXIST') return existing(path);
      throw error;
    }
  }
  return null;
}

interface ExportRequest {
  auditId: string;
  files: readonly ExportFileKind[];
  dir: string;
  dataDir: string;
}

async function exportAudit(
  repository: AuditRepository,
  { auditId, files, dir, dataDir }: ExportRequest,
  io: CliIo,
): Promise<number> {
  const report = repository.getAuditReport(auditId);
  if (report === null) return usage(io, `Audit introuvable : ${auditId}`);
  if (report.status !== 'review' && report.status !== 'done') {
    return usage(io, 'Cet audit n’a pas encore de résultats.');
  }
  const referential = loadRgaaReferential('4.1.2');
  const timeZone = systemTimeZone();
  const output: OutputFile[] = [];
  let refusal: string | null = null;
  if (files.includes('grille')) {
    const siteName = repository.getStatement(auditId)?.fields.siteName ?? null;
    const grid = gridFileOf(report, referential, { siteName, timeZone });
    if (grid.ok) output.push({ ...grid, done: 'Grille d’audit écrite' });
    else refusal = grid.message;
  }
  if (files.includes('rapport')) {
    const images = createAttachmentFiles(join(dataDir, ATTACHMENTS_DIRECTORY));
    const html = await reportFileOf(report, referential, {
      timeZone,
      readImage: (file) => images.read(auditId, file),
    });
    if (html.ok) output.push({ ...html, done: 'Rapport d’audit écrit' });
    else refusal = html.message;
  }
  const problem = output.length === 0 ? null : await writeNewFiles(dir, output);
  if (problem !== null) return usage(io, problem);
  for (const { name, done } of output) io.stdout(`${done} : ${join(dir, name)}\n`);
  if (refusal === null) return EXIT_CODE.ok;
  io.stderr(`${refusal}\n`);
  return EXIT_CODE.notAuditable;
}

function listAudits(repository: AuditRepository, io: CliIo): number {
  const audits = repository.listAudits();
  io.stdout(
    audits.length === 0
      ? 'Aucun audit enregistré.\n'
      : audits.map((audit) => auditLine(audit)).join(''),
  );
  return EXIT_CODE.ok;
}

/** `a11y-audit export` (spec 5.7, §6.2) : liste des audits, ou fichiers d'un audit ; code de sortie. */
export async function runExport(
  command: ExportCommand,
  io: CliIo,
  deps: ExportDeps,
): Promise<number> {
  const dataDir = dataDirOf(command, deps.env);
  if (dataDir === undefined) {
    return usage(io, 'Dossier de données manquant : --data <dossier> ou A11Y_DATA_DIR.');
  }
  const database = join(dataDir, AUDIT_DATABASE_FILE);
  // L'ouverture créerait la base : `export` ne fait que lire.
  if (!existsSync(database)) return usage(io, `Aucune base d’audits dans ${dataDir}`);
  let repository: AuditRepository;
  try {
    repository = (deps.openRepository ?? openSqliteAuditRepository)(database);
  } catch (error) {
    return usage(io, messageOf(error));
  }
  try {
    return command.auditId === undefined
      ? listAudits(repository, io)
      : await exportAudit(
          repository,
          {
            auditId: command.auditId,
            files: command.files,
            dir: command.out ?? '.',
            dataDir,
          },
          io,
        );
  } catch (error) {
    io.stderr(`Erreur imprévue : ${messageOf(error)}\n`);
    return EXIT_CODE.unexpected;
  } finally {
    repository.close();
  }
}
