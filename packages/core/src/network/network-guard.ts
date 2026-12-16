import type { LaunchOptions } from 'playwright-core';
import { parseAuditUrl } from '../collect/url.ts';
import { startEgressProxy, type EgressProxyOptions } from './egress-proxy.ts';
import { resolveTarget, systemResolve } from './resolve-target.ts';

export interface NetworkGuard {
  /** Réglages de lancement du navigateur (vides sans `A11Y_PUBLIC_ONLY`). */
  launchOptions: LaunchOptions;
  /** L'adresse peut-elle être auditée ? Un nom introuvable est accepté : le chargement dira l'erreur. */
  allowUrl(url: string): Promise<boolean>;
  close(): Promise<void>;
}

/** Variables transmises au navigateur protégé : ni clé d'IA ni réglage de l'application. */
const BROWSER_ENV = ['PATH', 'HOME', 'LANG', 'LC_ALL', 'TZ', 'TMPDIR'];

/** Réglage `A11Y_PUBLIC_ONLY` ; une valeur inconnue est une erreur, pour ne pas perdre la protection. */
function isPublicOnly(env: NodeJS.ProcessEnv): boolean {
  const value = env['A11Y_PUBLIC_ONLY']?.trim() ?? '';
  if (value === '1') return true;
  if (value === '' || value === '0') return false;
  throw new Error(`A11Y_PUBLIC_ONLY invalide : « ${value} » (attendu : 1 ou 0).`);
}

/** Protection réseau d'un audit, selon `A11Y_PUBLIC_ONLY` (spec 6.1, §5 et §6). */
export async function openNetworkGuard(
  env: NodeJS.ProcessEnv,
  options: EgressProxyOptions = {},
): Promise<NetworkGuard> {
  if (!isPublicOnly(env)) {
    return {
      launchOptions: {},
      allowUrl: () => Promise.resolve(true),
      close: () => Promise.resolve(),
    };
  }
  const proxy = await startEgressProxy(options);
  return {
    launchOptions: {
      // Playwright fait aussi passer par le proxy les adresses de la machine locale.
      proxy: { server: proxy.url },
      chromiumSandbox: true,
      env: Object.fromEntries(
        BROWSER_ENV.flatMap((name) => {
          const value = env[name];
          return value === undefined ? [] : [[name, value]];
        }),
      ),
      // WebRTC n'utilise pas le proxy en UDP : connexions directes interdites.
      args: ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp'],
    },
    async allowUrl(input) {
      const url = parseAuditUrl(input);
      // Adresse mal formée : le collecteur la refuse avec son propre message.
      if (url === undefined) return true;
      const defaultPort = url.protocol === 'https:' ? 443 : 80;
      const port = url.port === '' ? defaultPort : Number(url.port);
      const target = await resolveTarget(url.hostname, port, options.resolve ?? systemResolve);
      return target.kind !== 'refused';
    },
    close: () => proxy.close(),
  };
}
