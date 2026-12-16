import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { isPublicAddress } from './public-address.ts';

/** Toutes les adresses IP d'un nom ; rejet si le nom n'existe pas. */
export type Resolve = (hostname: string) => Promise<string[]>;

export type Target =
  { kind: 'allowed'; addresses: string[] } | { kind: 'refused' } | { kind: 'unresolved' };

const ALLOWED_PORTS: readonly number[] = [80, 443];

export const systemResolve: Resolve = async (hostname) =>
  (await lookup(hostname, { all: true })).map(({ address }) => address);

/**
 * Adresses où joindre `hostname` (IPv6 entre crochets ou non). Refusé si le port n'est pas celui du web
 * ou si une seule des adresses n'est pas publique. IPv4 d'abord : beaucoup de serveurs n'ont pas d'IPv6.
 */
export async function resolveTarget(
  hostname: string,
  port: number,
  resolve: Resolve,
): Promise<Target> {
  if (!ALLOWED_PORTS.includes(port)) return { kind: 'refused' };
  const host = hostname.replace(/^\[(.*)\]$/, '$1');
  let addresses: string[];
  try {
    addresses = isIP(host) === 0 ? await resolve(host) : [host];
  } catch {
    return { kind: 'unresolved' };
  }
  if (addresses.length === 0) return { kind: 'unresolved' };
  if (!addresses.every(isPublicAddress)) return { kind: 'refused' };
  return { kind: 'allowed', addresses: addresses.toSorted((a, b) => isIP(a) - isIP(b)) };
}
