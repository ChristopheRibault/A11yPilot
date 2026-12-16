import { createServer, request, type IncomingMessage } from 'node:http';
import { connect as tcpConnect, type AddressInfo } from 'node:net';
import { describe, expect, it, onTestFinished } from 'vitest';
import { startEgressProxy, type Resolve } from './index.ts';

// Filtre de sortie vu de son client, sans navigateur (spec 6.1, §5.2). Noms résolus par une table
// factice, connexions ramenées vers un serveur local : aucun réseau réel.

const PUBLIC = '20.30.40.50';

async function setup(resolve: Resolve) {
  const site = createServer((req, res) => {
    res.end(`${req.headers.host ?? ''}${req.url ?? ''}`);
  });
  await new Promise<void>((done) => site.listen(0, '127.0.0.1', done));
  onTestFinished(() => void site.close());
  const { port: sitePort } = site.address() as AddressInfo;
  const connections: string[] = [];
  const refused: string[] = [];
  const proxy = await startEgressProxy({
    resolve,
    connect(address, port) {
      connections.push(`${address}:${port}`);
      return tcpConnect(sitePort, '127.0.0.1');
    },
    onRefused: (target) => refused.push(target),
  });
  onTestFinished(() => proxy.close());
  const { hostname, port } = new URL(proxy.url);

  /** Requête HTTP par le proxy ; `null` si la connexion est fermée sans réponse. */
  const get = (url: string) =>
    new Promise<{ status: number; body: string } | null>((done) => {
      const req = request({ hostname, port, path: url, agent: false }, (res: IncomingMessage) => {
        let body = '';
        res.on('data', (chunk: Buffer) => (body += chunk.toString()));
        res.on('end', () => done({ status: res.statusCode ?? 0, body }));
      });
      req.setHeader('host', new URL(url).host);
      req.on('error', () => done(null));
      req.end();
    });
  /** Tunnel (HTTPS, WebSocket) : statut de la réponse à CONNECT. */
  const tunnel = (target: string) =>
    new Promise<number>((done, reject) => {
      const req = request({ hostname, port, method: 'CONNECT', path: target, agent: false });
      req.on('connect', (res, socket) => {
        socket.destroy();
        done(res.statusCode ?? 0);
      });
      req.on('error', reject);
      req.end();
    });
  return { proxy, get, tunnel, connections, refused };
}

const table =
  (names: Record<string, string[]>): Resolve =>
  (hostname) => {
    const addresses = names[hostname];
    return addresses === undefined
      ? Promise.reject(new Error(`ENOTFOUND ${hostname}`))
      : Promise.resolve(addresses);
  };

describe('startEgressProxy', () => {
  it('écoute sur la machine locale seulement', async () => {
    const { proxy } = await setup(table({}));
    expect(proxy.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  });

  it('site public : requête transmise, à l’adresse contrôlée', async () => {
    const { get, connections, refused } = await setup(table({ 'www.exemple.fr': [PUBLIC] }));
    expect(await get('http://www.exemple.fr/page?x=1')).toEqual({
      status: 200,
      body: 'www.exemple.fr/page?x=1',
    });
    expect(connections).toEqual([`${PUBLIC}:80`]);
    expect(refused).toEqual([]);
  });

  it('site public en HTTPS : tunnel ouvert', async () => {
    const { tunnel, connections } = await setup(table({ 'www.exemple.fr': [PUBLIC] }));
    expect(await tunnel('www.exemple.fr:443')).toBe(200);
    expect(connections).toEqual([`${PUBLIC}:443`]);
  });

  it.each([
    ['nom vers un réseau privé', 'interne.exemple.fr'],
    ['une adresse interne parmi plusieurs', 'mixte.exemple.fr'],
    ['adresse écrite directement', '169.254.169.254'],
    ['IPv6 écrite directement', '[::1]'],
  ])('refus, %s : aucune connexion, refus signalé', async (_case, host) => {
    const { get, tunnel, connections, refused } = await setup(
      table({ 'interne.exemple.fr': ['10.0.0.5'], 'mixte.exemple.fr': [PUBLIC, '10.0.0.5'] }),
    );
    expect(await get(`http://${host}/`)).toBeNull();
    expect(await tunnel(`${host}:443`)).toBe(403);
    expect(connections).toEqual([]);
    expect(refused).toEqual([`${host}:80`, `${host}:443`]);
  });

  it('port autre que 80 et 443 : refusé', async () => {
    const { get, tunnel, connections } = await setup(table({ 'www.exemple.fr': [PUBLIC] }));
    expect(await get('http://www.exemple.fr:8080/')).toBeNull();
    expect(await tunnel('www.exemple.fr:22')).toBe(403);
    expect(connections).toEqual([]);
  });

  it('nom qui change d’adresse : une résolution par connexion, l’adresse contrôlée est celle jointe', async () => {
    const answers = [[PUBLIC], ['10.0.0.5']];
    let calls = 0;
    const { get, connections } = await setup(() => Promise.resolve(answers[calls++] ?? []));
    expect((await get('http://change.exemple.fr/'))?.status).toBe(200);
    expect(calls).toBe(1);
    expect(await get('http://change.exemple.fr/')).toBeNull();
    expect(connections).toEqual([`${PUBLIC}:80`]);
  });

  it('première adresse injoignable : la suivante est essayée, IPv4 d’abord', async () => {
    const site = createServer((_req, res) => res.end('ok'));
    await new Promise<void>((done) => site.listen(0, '127.0.0.1', done));
    onTestFinished(() => void site.close());
    const tried: string[] = [];
    const proxy = await startEgressProxy({
      resolve: () => Promise.resolve(['2606:4700::1111', '20.30.40.1', PUBLIC]),
      connect(address) {
        tried.push(address);
        // Port 1 : personne n'écoute.
        return tcpConnect(
          address === PUBLIC ? (site.address() as AddressInfo).port : 1,
          '127.0.0.1',
        );
      },
    });
    onTestFinished(() => proxy.close());
    const { hostname, port } = new URL(proxy.url);
    const status = await new Promise<number>((done, reject) => {
      const req = request({ hostname, port, path: 'http://www.exemple.fr/', agent: false });
      req.on('response', (res) => {
        res.resume();
        done(res.statusCode ?? 0);
      });
      req.on('error', reject);
      req.end();
    });
    expect(status).toBe(200);
    expect(tried).toEqual(['20.30.40.1', PUBLIC]);
  });

  it('nom introuvable : pas de connexion, le filtre continue de servir', async () => {
    const { get, tunnel, connections, refused } = await setup(
      table({ 'www.exemple.fr': [PUBLIC] }),
    );
    expect(await get('http://absent.exemple.fr/')).toBeNull();
    expect(await tunnel('absent.exemple.fr:443')).toBe(502);
    expect(connections).toEqual([]);
    expect(refused).toEqual([]);
    expect((await get('http://www.exemple.fr/'))?.status).toBe(200);
  });

  it('demande mal formée : refusée, le filtre continue de servir', async () => {
    const { tunnel, get } = await setup(table({ 'www.exemple.fr': [PUBLIC] }));
    expect(await tunnel('n’importe quoi'.normalize('NFD').replace(/[^a-z]/g, ''))).toBe(400);
    expect((await get('http://www.exemple.fr/'))?.status).toBe(200);
  });

  it('close : plus rien n’est accepté', async () => {
    const { proxy, get } = await setup(table({ 'www.exemple.fr': [PUBLIC] }));
    await proxy.close();
    expect(await get('http://www.exemple.fr/')).toBeNull();
  });
});
