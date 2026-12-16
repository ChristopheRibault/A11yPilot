import { request } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ask, FAKE_KEY, GUESTS, HTTP_PORT, ORIGIN, startStack, type Stack } from './stack.ts';

// Image et accès (spec 6.1, §4, §6 et §7) : les vrais conteneurs, sur la machine locale. Aucun site
// distant n'est audité.

let stack: Stack;
let started: Stack | undefined;

beforeAll(async () => {
  started = await startStack();
  stack = started;
});

afterAll(() => started?.stop());

/** Script exécuté par Node dans l'application, avec ses paquets. */
const node = (script: string) =>
  stack.exec('node', '--input-type=module', '--eval', script).then((out) => out.trim());

/** Crée un brouillon d'une page ; rend son adresse. */
async function createDraft(name: string, url: string): Promise<string> {
  const form = { name, noAi: 'on', 'page-0-url': url, 'page-0-label': '', 'page-0-type': 'autre' };
  const answer = await ask('/audits/nouveau/envoi', { form });
  expect(answer.status).toBe(303);
  const location = new URL(String(answer.headers['location']), ORIGIN);
  expect(location.origin).toBe(ORIGIN);
  expect(location.pathname).toMatch(/^\/audits\/[0-9a-f-]{36}$/);
  return location.pathname;
}

describe('accès (spec 6.1, §4)', () => {
  it.each(['/', '/audits', '/logo.png', '/audits/nouveau', '/inconnu'])(
    'sans mot de passe : %s refusé',
    async (path) => {
      const answer = await ask(path, { auth: null });
      expect(answer.status).toBe(401);
      expect(answer.body).not.toContain('AllyTandem');
    },
  );

  it.each([
    ['mauvais mot de passe', 'camille:faux'],
    ['mot de passe d’un autre invité', `camille:${GUESTS.sami}`],
    ['inconnu', `robin:${GUESTS.sami}`],
  ])('%s : refusé', async (_case, auth) => {
    expect((await ask('/', { auth })).status).toBe(401);
  });

  it.each(Object.entries(GUESTS))('%s, avec son mot de passe : accueil', async (name, password) => {
    const answer = await ask('/', { auth: `${name}:${password}` });
    expect(answer.status).toBe(200);
    expect(answer.body).toContain('AllyTandem');
  });

  it('HTTP : renvoyé vers HTTPS, sans rien montrer', async () => {
    const status = await new Promise<number>((resolve, reject) => {
      const req = request({ port: HTTP_PORT, host: '127.0.0.1', headers: { host: 'localhost' } });
      req.on('response', (res) => {
        expect(res.headers.location).toMatch(/^https:\/\/localhost/);
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on('error', reject);
      req.end();
    });
    expect(status).toBe(308);
  });

  it('seul Caddy est exposé', async () => {
    const config = JSON.parse(await stack.compose('config', '--format', 'json')) as {
      services: Record<string, { ports?: unknown[] }>;
    };
    const exposed = Object.entries(config.services).filter(([, { ports }]) => ports?.length);
    expect(exposed.map(([name]) => name)).toEqual(['proxy']);
  });
});

describe('formulaires à travers Caddy (spec 6.1, §4)', () => {
  it('envoi depuis l’application : brouillon créé, visible dans la liste', async () => {
    await createDraft('Médiathèque des Tilleuls', 'https://exemple.fr/');
    expect((await ask('/audits')).body).toContain('Médiathèque des Tilleuls');
  });

  it('envoi depuis un autre site : refusé', async () => {
    const answer = await ask('/audits/nouveau/envoi', {
      form: { name: 'Intrus' },
      origin: 'https://autre.exemple.fr',
    });
    expect(answer.status).toBe(403);
  });
});

describe('conteneur de l’application (spec 6.1, §7)', () => {
  it('compte sans privilèges, aucune capacité', async () => {
    expect(await stack.exec('id', '-u')).not.toMatch(/^0\b/);
    expect(await stack.exec('grep', 'CapEff', '/proc/self/status')).toMatch(/\t0+\s*$/);
  });

  it('écriture possible dans /data, impossible dans l’application', async () => {
    await stack.exec('touch', '/data/essai');
    await stack.exec('rm', '/data/essai');
    await expect(stack.exec('touch', '/app/essai')).rejects.toThrow(/Read-only|Permission denied/);
  });

  it('image sans secrets ni données locales', async () => {
    const found = await stack.exec(
      ...['find', '/app', '-not', '-path', '*/node_modules/*'],
      ...['(', '-name', '.env*', '-o', '-name', 'DevData', '-o', '-name', '.git'],
      ...['-o', '-name', 'invites', ')', '-print'],
    );
    const paths = found.split('\n').filter((path) => path !== '' && !path.endsWith('.example'));
    expect(paths).toEqual([]);
  });

  it('protection réseau active', async () => {
    expect((await stack.exec('printenv', 'A11Y_PUBLIC_ONLY')).trim()).toBe('1');
    expect((await stack.exec('printenv', 'A11Y_DATA_DIR')).trim()).toBe('/data');
  });

  it('Java : le Nu Html Checker répond', async () => {
    const output = await node(`
      import { runNuHtml } from '@allytandem/core';
      const { messages } = await runNuHtml('<!DOCTYPE html><html lang="fr"><title>x</title><p id=a><p id=a>');
      console.log(messages.filter(({ type }) => type === 'error').length);
    `);
    expect(Number(output)).toBeGreaterThan(0);
  });

  it('Chromium : démarre avec son bac à sable, sans la clé de l’IA', async () => {
    const output = await node(`
      import { readFileSync, readdirSync } from 'node:fs';
      import { openNetworkGuard } from '@allytandem/core';
      import { chromium } from 'playwright';
      const guard = await openNetworkGuard(process.env);
      const browser = await chromium.launch(guard.launchOptions);
      const page = await browser.newPage();
      await page.setContent('<title>Essai</title>');
      const read = (pid, file) => { try { return readFileSync('/proc/' + pid + '/' + file, 'utf8'); } catch { return ''; } };
      const chrome = readdirSync('/proc').filter((pid) => /^\\d+$/.test(pid) && /chrom|headless/i.test(read(pid, 'cmdline').split('\\0')[0]));
      console.log(JSON.stringify({
        title: await page.title(),
        sandbox: guard.launchOptions.chromiumSandbox,
        processes: chrome.length,
        unsandboxed: chrome.some((pid) => read(pid, 'cmdline').includes('--no-sandbox')),
        key: chrome.some((pid) => read(pid, 'environ').includes(process.env.ANTHROPIC_API_KEY)),
        parentKey: process.env.ANTHROPIC_API_KEY,
      }));
      await browser.close();
      await guard.close();
    `);
    expect(JSON.parse(output)).toEqual({
      title: 'Essai',
      sandbox: true,
      processes: expect.any(Number) as number,
      unsandboxed: false,
      key: false,
      parentKey: FAKE_KEY,
    });
    expect((JSON.parse(output) as { processes: number }).processes).toBeGreaterThan(0);
  });
});

describe('audit lancé dans le conteneur (spec 6.1, §5 et §7)', () => {
  it('adresse interne : refusée, l’audit va au bout, aucun processus oublié', async () => {
    // L'application elle-même, vue de l'intérieur : ce qu'un invité ne doit pas pouvoir capturer.
    const path = await createDraft('Adresse interne', 'http://localhost:3000/audits');
    expect((await ask(`${path}/lancer`, { form: {} })).status).toBe(303);
    const progress = async () =>
      JSON.parse((await ask(`${path}/avancement`)).body) as { finished: boolean };
    await expect.poll(progress, { timeout: 90_000, interval: 1_000 }).toMatchObject({
      finished: true,
    });
    const { body } = await ask(path);
    expect(body).toContain('Adresse refusée : seuls les sites publics');
    const states = await stack.exec('sh', '-c', 'cat /proc/[0-9]*/stat 2>/dev/null || true');
    expect(states.split('\n').filter((line) => /\) Z /.test(line))).toEqual([]);
  });

  it('données gardées après une recréation des conteneurs', async () => {
    await createDraft('Jardin botanique', 'https://exemple.fr/');
    await stack.compose('up', '--detach', '--force-recreate', '--wait');
    expect((await ask('/audits')).body).toContain('Jardin botanique');
  });
});

describe('sauvegardes (spec 6.1, §16)', () => {
  const backup = (...args: string[]) => stack.compose('run', '--rm', '-T', 'backup', ...args);

  it('conteneur sans privilèges, sans réseau et sans clé de l’IA', async () => {
    const inside = (...command: string[]) => stack.compose('exec', '-T', 'backup', ...command);
    expect(await inside('id', '-u')).not.toMatch(/^0\b/);
    expect(await inside('printenv')).not.toContain(FAKE_KEY);
    const interfaces = await inside('ls', '/sys/class/net');
    expect(interfaces.split(/\s+/)).not.toContain('eth0');
  });

  it('sauvegarde, perte des données, restauration : audits retrouvés', async () => {
    await createDraft('Théâtre des Marronniers', 'https://exemple.fr/');
    const name = /allytandem-\S+\.tar\.gz/.exec(await backup('sauvegarder'))?.[0] ?? '';
    expect(await backup('lister')).toContain(name);
    // L'application ne voit pas les archives.
    expect((await stack.exec('ls', '-A', '/backups')).trim()).toBe('');

    // Données en service : restauration refusée.
    await expect(backup('restaurer', name)).rejects.toThrow(/Restauration refusée/);

    await stack.compose('down');
    await stack.removeData();
    await backup('restaurer', name);
    await stack.compose('up', '--detach', '--wait');
    expect((await ask('/audits')).body).toContain('Théâtre des Marronniers');
    // L'application écrit bien dans les données restaurées.
    await createDraft('Office de tourisme', 'https://exemple.fr/');
  });
});
