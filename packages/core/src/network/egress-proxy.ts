import { once } from 'node:events';
import {
  createServer,
  request as httpRequest,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { connect as tcpConnect, type AddressInfo, type Socket } from 'node:net';
import type { Duplex } from 'node:stream';
import { resolveTarget, systemResolve, type Resolve } from './resolve-target.ts';

/** Ouvre une connexion vers une adresse IP déjà contrôlée. */
export type Connect = (address: string, port: number) => Socket;

export interface EgressProxyOptions {
  /** Défaut : résolution du système. */
  resolve?: Resolve;
  /** Défaut : connexion TCP. */
  connect?: Connect;
  /** Connexion refusée : `<hôte>:<port>`. */
  onRefused?: (target: string) => void;
}

export interface EgressProxy {
  /** `http://127.0.0.1:<port>`, à donner au navigateur. */
  url: string;
  close(): Promise<void>;
}

type Opened = { kind: 'open'; socket: Socket } | { kind: 'refused' } | { kind: 'unreachable' };

const CONNECT_TIMEOUT_MS = 10_000;

/** En-têtes propres à une connexion, à ne pas transmettre à la suivante. */
const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'proxy-authorization']);

/** En-têtes bruts (nom, valeur, nom, valeur…) sans ceux propres à la connexion ; doublons gardés. */
const forwardedHeaders = (raw: readonly string[]): string[] =>
  raw.filter((_, i) => !HOP_BY_HOP.has((raw[i - (i % 2)] ?? '').toLowerCase()));

/** Connexion établie, ou `null` (refus, coupure, délai dépassé). */
async function established(socket: Socket): Promise<Socket | null> {
  try {
    await once(socket, 'connect', { signal: AbortSignal.timeout(CONNECT_TIMEOUT_MS) });
    return socket;
  } catch {
    socket.destroy();
    return null;
  }
}

/** Relie deux connexions ; la fin ou l'erreur de l'une ferme l'autre. */
function tunnel(client: Duplex, upstream: Socket): void {
  client.on('error', () => upstream.destroy());
  upstream.on('error', () => client.destroy());
  client.on('close', () => upstream.destroy());
  upstream.on('close', () => client.destroy());
  client.pipe(upstream);
  upstream.pipe(client);
}

/**
 * Filtre de sortie (spec 6.1, §5.2) : petit proxy HTTP local, seul chemin du navigateur vers le réseau.
 * Chaque connexion est résolue une fois, contrôlée, puis ouverte vers l'adresse contrôlée.
 */
export async function startEgressProxy(options: EgressProxyOptions = {}): Promise<EgressProxy> {
  const resolve = options.resolve ?? systemResolve;
  const connect = options.connect ?? ((host, port) => tcpConnect({ host, port }));
  /** Connexions ouvertes des deux côtés : un tunnel n'est plus suivi par le serveur HTTP. */
  const sockets = new Set<Socket>();
  const track = (socket: Socket): Socket => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    return socket;
  };

  async function open(hostname: string, port: number): Promise<Opened> {
    const target = await resolveTarget(hostname, port, resolve);
    if (target.kind === 'refused') {
      options.onRefused?.(`${hostname}:${port}`);
      return { kind: 'refused' };
    }
    if (target.kind === 'unresolved') return { kind: 'unreachable' };
    for (const address of target.addresses) {
      // L'une après l'autre : la suivante ne sert que si la précédente est injoignable.
      const socket = await established(track(connect(address, port))); // NOSONAR
      if (socket !== null) return { kind: 'open', socket };
    }
    return { kind: 'unreachable' };
  }

  /** Requête `http:` : transmise, ou connexion fermée sans réponse (page « injoignable »). */
  async function forward(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = URL.parse(req.url ?? '');
    const opened =
      url?.protocol === 'http:'
        ? await open(url.hostname, url.port === '' ? 80 : Number(url.port))
        : null;
    if (url === null || opened?.kind !== 'open') {
      req.socket.destroy();
      return;
    }
    const { socket } = opened;
    const upstream = httpRequest({
      createConnection: () => socket,
      method: req.method,
      path: `${url.pathname}${url.search}`,
      headers: forwardedHeaders(req.rawHeaders),
      setHost: false,
    });
    upstream.on('response', (answer) => {
      res.writeHead(
        answer.statusCode ?? 502,
        answer.statusMessage,
        forwardedHeaders(answer.rawHeaders),
      );
      answer.on('error', () => res.destroy());
      answer.pipe(res);
    });
    upstream.on('error', () => res.destroy());
    res.on('close', () => socket.destroy());
    req.pipe(upstream);
  }

  /** Tunnel (HTTPS, WebSocket) : ouvert vers l'adresse contrôlée, ou refusé. */
  async function openTunnel(req: IncomingMessage, client: Duplex, head: Buffer): Promise<void> {
    const answer = (status: string) => client.end(`HTTP/1.1 ${status}\r\n\r\n`);
    const [, hostname, port] = /^(\[[\da-f:.]+\]|[^\s:/@]+):(\d+)$/i.exec(req.url ?? '') ?? [];
    if (hostname === undefined || port === undefined) {
      answer('400 Bad Request');
      return;
    }
    const opened = await open(hostname, Number(port));
    if (opened.kind !== 'open') {
      answer(opened.kind === 'refused' ? '403 Forbidden' : '502 Bad Gateway');
      return;
    }
    client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    opened.socket.write(head);
    tunnel(client, opened.socket);
  }

  const server = createServer((req, res) => {
    forward(req, res).catch(() => res.destroy());
  });
  server.on('connection', track);
  server.on('connect', (req: IncomingMessage, client: Duplex, head: Buffer) => {
    // Coupure par le navigateur pendant l'ouverture : sans conséquence pour le filtre.
    client.on('error', () => client.destroy());
    openTunnel(req, client, head).catch(() => client.destroy());
  });
  server.on('clientError', (_error, client) => client.destroy());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((done) => {
        server.close(() => done());
        for (const socket of sockets) socket.destroy();
      }),
  };
}
