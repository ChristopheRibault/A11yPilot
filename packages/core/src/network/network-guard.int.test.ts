import { createSocket } from 'node:dgram';
import { createServer } from 'node:http';
import { connect as tcpConnect, type AddressInfo } from 'node:net';
import { networkInterfaces } from 'node:os';
import { chromium, type Browser } from 'playwright';
import { afterAll, afterEach, beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { collectPage, createAuditContext } from '../collect/index.ts';
import { openNetworkGuard, type NetworkGuard } from './index.ts';

// Navigateur réel derrière le filtre (spec 6.1, §5.2 et §10) : quoi que fasse une page publique, le
// serveur « interne » ne reçoit rien. Noms factices, tout est ramené vers des serveurs locaux.

const PUBLIC = '20.30.40.50';
const hits: string[] = [];
const pages = new Map<string, string>();
const refused: string[] = [];

const internal = createServer((req, res) => {
  hits.push(`${req.method ?? ''} ${req.url ?? ''}`);
  res.setHeader('access-control-allow-origin', '*');
  res.end('secret');
});
internal.on('upgrade', (req, socket) => {
  hits.push(`upgrade ${req.url ?? ''}`);
  socket.destroy();
});
const site = createServer((req, res) => {
  const path = req.url ?? '/';
  if (path.startsWith('/vers?')) {
    res.writeHead(302, { location: decodeURIComponent(path.slice('/vers?'.length)) }).end();
    return;
  }
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(
    `<!DOCTYPE html><html lang="fr"><title>Site</title>${pages.get(path) ?? '<p>Bonjour</p>'}`,
  );
});
const portOf = (server: typeof site) => (server.address() as AddressInfo).port;
const listen = (server: typeof site) =>
  new Promise<void>((done) => server.listen(0, '127.0.0.1', done));

let plain: Browser;
let guard: NetworkGuard | undefined;
let guarded: Browser | undefined;

beforeAll(async () => {
  await Promise.all([listen(internal), listen(site)]);
  plain = await chromium.launch();
});

afterEach(() => {
  hits.length = 0;
  refused.length = 0;
});

afterAll(async () => {
  await Promise.all([plain.close(), guarded?.close()]);
  await guard?.close();
  internal.close();
  site.close();
});

/** Navigateur protégé, lancé une fois. Bac à sable coupé : indisponible sur certaines machines de CI. */
async function guardedBrowser(): Promise<Browser> {
  guard ??= await openNetworkGuard(
    { ...process.env, A11Y_PUBLIC_ONLY: '1' },
    {
      resolve: (hostname) =>
        Promise.resolve(hostname === 'www.exemple.fr' ? [PUBLIC] : ['10.0.0.5']),
      // Une adresse interne qui passerait le contrôle atteindrait le serveur « interne ».
      connect: (address) => tcpConnect(portOf(address === PUBLIC ? site : internal), '127.0.0.1'),
      onRefused: (target) => refused.push(target),
    },
  );
  guarded ??= await chromium.launch({ ...guard.launchOptions, chromiumSandbox: false });
  return guarded;
}

async function pageOf(browser: Browser) {
  const context = await createAuditContext(browser);
  onTestFinished(() => context.close());
  return { context, page: await context.newPage() };
}

/** Moyens pour une page d'atteindre une autre adresse. */
const ATTEMPTS: [string, (origin: string) => string][] = [
  ['image', (o) => `<img src="${o}/image" alt="">`],
  ['script', (o) => `<script src="${o}/script"></script>`],
  ['cadre', (o) => `<iframe src="${o}/cadre" title="Cadre"></iframe>`],
  ['requête de script', (o) => `<script>fetch('${o}/fetch', { mode: 'no-cors' })</script>`],
  ['WebSocket', (o) => `<script>new WebSocket('${o.replace('http', 'ws')}/ws')</script>`],
  ['fenêtre', (o) => `<script>window.open('${o}/fenetre')</script>`],
];

describe('navigateur derrière le filtre de sortie', () => {
  it.each(ATTEMPTS)(
    'témoin, sans filtre : %s, le serveur interne est atteint',
    async (name, html) => {
      const { page } = await pageOf(plain);
      pages.set(
        `/temoin/${encodeURIComponent(name)}`,
        html(`http://127.0.0.1:${portOf(internal)}`),
      );
      await page.goto(`http://127.0.0.1:${portOf(site)}/temoin/${encodeURIComponent(name)}`);
      await expect.poll(() => hits.length).toBeGreaterThan(0);
    },
  );

  it('page publique : chargée à travers le filtre', async () => {
    const { page } = await pageOf(await guardedBrowser());
    await page.goto('http://www.exemple.fr/');
    expect(await page.title()).toBe('Site');
  });

  it.each(ATTEMPTS)('%s vers une adresse interne : rien ne l’atteint', async (name, html) => {
    const { page } = await pageOf(await guardedBrowser());
    // Par un nom, puis par l'adresse locale (que Chromium joint sans proxy par défaut).
    pages.set(
      `/${encodeURIComponent(name)}`,
      html('http://interne.exemple.fr') + html(`http://127.0.0.1:${portOf(internal)}`),
    );
    await page.goto(`http://www.exemple.fr/${encodeURIComponent(name)}`);
    await expect
      .poll(() => refused.some((target) => target.startsWith('interne.exemple.fr')))
      .toBe(true);
    await page.waitForTimeout(300);
    expect(hits).toEqual([]);
  });

  it('redirection vers une adresse interne : page non auditable', async () => {
    const { context } = await pageOf(await guardedBrowser());
    const target = encodeURIComponent('http://interne.exemple.fr/secrets');
    const result = await collectPage(context, `http://www.exemple.fr/vers?${target}`);
    expect(result).toMatchObject({ ok: false, error: { kind: 'unreachable' } });
    expect(hits).toEqual([]);
    expect(refused).toContain('interne.exemple.fr:80');
  });

  it('WebRTC : aucun paquet UDP hors du filtre (témoin sans filtre)', async () => {
    const socket = createSocket('udp4');
    // Adresse de la machine sur son réseau : Chromium n'envoie rien par WebRTC à 127.0.0.1. Les paquets
    // ne quittent pas la machine.
    const host =
      Object.values(networkInterfaces())
        .flat()
        .find((entry) => entry?.family === 'IPv4' && !entry.internal)?.address ?? '127.0.0.1';
    let packets = 0;
    socket.on('message', () => (packets += 1));
    await new Promise<void>((done) => socket.bind(0, '0.0.0.0', done));
    onTestFinished(() => void socket.close());
    const probe = async (browser: Browser, url: string) => {
      const { context, page } = await pageOf(browser);
      await page.goto(url);
      await page.evaluate(async (server) => {
        const peer = new RTCPeerConnection({ iceServers: [{ urls: `stun:${server}` }] });
        peer.createDataChannel('essai');
        await peer.setLocalDescription(await peer.createOffer());
      }, `${host}:${socket.address().port}`);
      await page.waitForTimeout(1_500);
      // Chromium répète ses demandes tant que la page est ouverte.
      await context.close();
    };
    await probe(plain, `http://127.0.0.1:${portOf(site)}/`);
    expect(packets, 'témoin').toBeGreaterThan(0);
    packets = 0;
    await probe(await guardedBrowser(), 'http://www.exemple.fr/');
    expect(packets).toBe(0);
  });
});
