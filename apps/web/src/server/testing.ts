// Outils des tests unitaires de la couche de services : jamais utilisés en production.
import {
  createMemoryArtifactStore,
  loadRgaaReferential,
  type ArtifactStore,
  type AuditRepository,
} from '@a11y-auditor/core/store';
import type { ServiceContext } from './context.ts';
import type { AttachmentFiles } from './services/attachment-files.ts';
import type { JobRunner } from './jobs/job-runner.ts';

export interface FakeJobRunner extends JobRunner {
  started: string[];
  cancelled: number[];
  /** Prochain `start` en échec (message), une fois. */
  failNextStart(message: string): void;
  /** Processus encore vivants (défaut : tous) ; un `cancel` d'un autre rend `false`. */
  alive: Set<number>;
}

/** Exécuteur factice : note les lancements et les arrêts, pids 1000, 1001… */
export function createFakeJobRunner(): FakeJobRunner {
  let nextPid = 1000;
  let failure: string | null = null;
  const runner: FakeJobRunner = {
    started: [],
    cancelled: [],
    alive: new Set(),
    failNextStart(message) {
      failure = message;
    },
    start(auditId) {
      if (failure !== null) {
        const message = failure;
        failure = null;
        throw new Error(message);
      }
      runner.started.push(auditId);
      const pid = nextPid++;
      runner.alive.add(pid);
      return { pid };
    },
    cancel(pid) {
      if (!runner.alive.has(pid)) return false;
      runner.cancelled.push(pid);
      return true;
    },
  };
  return runner;
}

/** Images de l'auditeur en mémoire ; `files` : contenu par `<audit>/<fichier>`. */
export interface MemoryAttachmentFiles extends AttachmentFiles {
  files: Map<string, Uint8Array>;
}

export function createMemoryAttachmentFiles(): MemoryAttachmentFiles {
  const files = new Map<string, Uint8Array>();
  const key = (auditId: string, file: string) => `${auditId}/${file}`;
  return {
    files,
    write: (auditId, file, data) => {
      if (files.has(key(auditId, file))) return Promise.reject(new Error('fichier déjà écrit'));
      files.set(key(auditId, file), data.slice());
      return Promise.resolve();
    },
    read: (auditId, file) => Promise.resolve(files.get(key(auditId, file))?.slice() ?? null),
    remove: (auditId, file) => {
      files.delete(key(auditId, file));
      return Promise.resolve();
    },
  };
}

/**
 * Contexte des services sur un dépôt donné : Paris, identifiants prévisibles, IA non configurée,
 * entrepôt des preuves en mémoire (un par audit, gardé), images de l'auditeur en mémoire.
 */
export function testContext(
  repository: AuditRepository,
  overrides: Partial<ServiceContext> = {},
): ServiceContext & { jobRunner: FakeJobRunner } {
  let next = 0;
  const jobRunner = createFakeJobRunner();
  const stores = new Map<string, ArtifactStore>();
  const artifactsFor = (auditId: string): ArtifactStore => {
    const store = stores.get(auditId) ?? createMemoryArtifactStore();
    stores.set(auditId, store);
    return store;
  };
  return {
    repository,
    referential: loadRgaaReferential('4.1.2'),
    timeZone: 'Europe/Paris',
    engine: { name: '@a11y-auditor/core', version: '0.0.0' },
    newId: () => `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`,
    aiAvailable: false,
    artifactsFor,
    attachmentFiles: createMemoryAttachmentFiles(),
    ...overrides,
    jobRunner: (overrides.jobRunner as FakeJobRunner | undefined) ?? jobRunner,
  };
}
