import { execFile } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const COMPOSE_FILE = fileURLToPath(new URL('../compose.yaml', import.meta.url));

/** Projet Docker à part : ne touche ni aux conteneurs ni au volume d'une vraie installation. */
const PROJECT = 'allytandem-test';
export const HTTP_PORT = 18080;
export const HTTPS_PORT = 18443;
export const ORIGIN = `https://localhost:${HTTPS_PORT}`;
/** Clé factice : sert à vérifier où elle est visible ; jamais envoyée (audits sans IA). */
export const FAKE_KEY = 'cle-factice-de-test';
export const GUESTS = { camille: 'tilleuls-mesange-violon', sami: 'botanique-lanterne-quai' };

export interface Answer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

export interface AskOptions {
  /** `null` : sans identifiant. Défaut : Camille. */
  auth?: string | null;
  form?: Record<string, string>;
  origin?: string;
}

/** Requête à travers Caddy (certificat local, non vérifié), sans suivre les redirections. */
export function ask(path: string, options: AskOptions = {}): Promise<Answer> {
  const { auth = `camille:${GUESTS.camille}`, form, origin = ORIGIN } = options;
  const body = form === undefined ? undefined : new URLSearchParams(form).toString();
  return new Promise((resolve, reject) => {
    const req = request(
      new URL(path, ORIGIN),
      {
        method: body === undefined ? 'GET' : 'POST',
        rejectUnauthorized: false,
        ...(auth === null ? {} : { auth }),
        headers:
          body === undefined
            ? {}
            : {
                origin,
                'content-type': 'application/x-www-form-urlencoded',
                'content-length': Buffer.byteLength(body),
              },
      },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (text += chunk));
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body: text }),
        );
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}

export interface Stack {
  compose(...args: string[]): Promise<string>;
  /** Commande dans le conteneur de l'application. */
  exec(...command: string[]): Promise<string>;
  /** Supprime le volume des données (conteneurs arrêtés), comme après une perte du disque. */
  removeData(): Promise<void>;
  stop(): Promise<void>;
}

/** Construit l'image et démarre les deux conteneurs avec une configuration factice. */
export async function startStack(): Promise<Stack> {
  const dir = mkdtempSync(join(tmpdir(), 'a11y-deploy-'));
  // Lu par Caddy, sous un autre compte.
  chmodSync(dir, 0o755);
  const envFile = join(dir, 'env');
  const guestsFile = join(dir, 'invites');
  writeFileSync(
    envFile,
    [
      'A11Y_DOMAIN=localhost',
      `A11Y_HTTP_PORT=${HTTP_PORT}`,
      `A11Y_HTTPS_PORT=${HTTPS_PORT}`,
      `A11Y_ENV_FILE=${envFile}`,
      `A11Y_GUESTS_FILE=${guestsFile}`,
      `ANTHROPIC_API_KEY=${FAKE_KEY}`,
    ].join('\n'),
  );
  writeFileSync(guestsFile, '');

  const compose = async (...args: string[]): Promise<string> => {
    const { stdout } = await run(
      'docker',
      ['compose', '-p', PROJECT, '-f', COMPOSE_FILE, '--env-file', envFile, ...args],
      { maxBuffer: 64 * 1024 * 1024 },
    );
    return stdout;
  };
  const stop = async () => {
    try {
      await compose('down', '--volumes', '--remove-orphans');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  try {
    const lines: string[] = [];
    for (const [name, password] of Object.entries(GUESTS)) {
      const command = ['caddy', 'hash-password', '--plaintext', password];
      const hash = await compose('run', '--rm', '--no-deps', '-T', 'proxy', ...command); // NOSONAR
      lines.push(`${name} ${hash.trim()}`);
    }
    writeFileSync(guestsFile, `${lines.join('\n')}\n`);
    await compose('up', '--build', '--detach', '--wait');
  } catch (error) {
    // L'erreur du démarrage prime sur celle de l'arrêt.
    await stop().catch(() => undefined);
    throw error;
  }
  return {
    compose,
    exec: (...command) => compose('exec', '-T', 'app', ...command),
    removeData: async () => {
      await run('docker', ['volume', 'rm', `${PROJECT}_data`]);
    },
    stop,
  };
}
