import { describe, expect, it, onTestFinished } from 'vitest';
import { openNetworkGuard, type Resolve } from './index.ts';

// Réglage A11Y_PUBLIC_ONLY (spec 6.1, §5.1, §5.3 et §6).

const resolve: Resolve = (hostname) => {
  const addresses: Record<string, string[]> = {
    'www.exemple.fr': ['20.30.40.50'],
    'interne.exemple.fr': ['10.0.0.5'],
    localhost: ['::1', '127.0.0.1'],
  };
  const found = addresses[hostname];
  return found === undefined
    ? Promise.reject(new Error(`ENOTFOUND ${hostname}`))
    : Promise.resolve(found);
};

async function open(env: NodeJS.ProcessEnv) {
  const guard = await openNetworkGuard(env, { resolve });
  onTestFinished(() => guard.close());
  return guard;
}

describe('openNetworkGuard', () => {
  it.each([{}, { A11Y_PUBLIC_ONLY: '' }, { A11Y_PUBLIC_ONLY: '0' }])(
    'sans protection (%o) : navigateur inchangé, localhost auditable',
    async (env) => {
      const guard = await open(env);
      expect(guard.launchOptions).toEqual({});
      expect(await guard.allowUrl('http://localhost:3000/')).toBe(true);
    },
  );

  it.each(['true', 'oui', '2'])(
    'valeur inconnue « %s » : refusée, jamais ignorée',
    async (value) => {
      await expect(openNetworkGuard({ A11Y_PUBLIC_ONLY: value }, { resolve })).rejects.toThrow(
        `A11Y_PUBLIC_ONLY invalide : « ${value} » (attendu : 1 ou 0).`,
      );
    },
  );

  it('avec protection : passage par le filtre, bac à sable, WebRTC sans connexion directe', async () => {
    const { launchOptions } = await open({ A11Y_PUBLIC_ONLY: '1' });
    expect(launchOptions.proxy?.server).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(launchOptions.proxy?.bypass).toBeUndefined();
    expect(launchOptions.chromiumSandbox).toBe(true);
    expect(launchOptions.args?.join(' ')).toContain('disable_non_proxied_udp');
  });

  it('avec protection : environnement réduit, sans clé ni réglage de l’application', async () => {
    const { launchOptions } = await open({
      A11Y_PUBLIC_ONLY: '1',
      PATH: '/usr/bin',
      HOME: '/home/app',
      ANTHROPIC_API_KEY: 'cle-factice',
      A11Y_LLM_API_KEY: 'cle-factice',
      AUTRE_SECRET: 'cle-factice',
    });
    expect(launchOptions.env).toEqual({ PATH: '/usr/bin', HOME: '/home/app' });
  });

  it.each([
    'http://www.exemple.fr/',
    'https://www.exemple.fr/contact',
    'https://www.exemple.fr:443/',
    // Nom introuvable : le chargement donnera l'erreur habituelle.
    'https://absent.exemple.fr/',
  ])('adresse acceptée : %s', async (url) => {
    expect(await (await open({ A11Y_PUBLIC_ONLY: '1' })).allowUrl(url)).toBe(true);
  });

  it.each([
    'http://localhost/',
    'http://127.0.0.1/',
    'http://127.1/',
    'http://0x7f000001/',
    'http://2130706433/',
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://169.254.169.254/latest/meta-data/',
    'http://interne.exemple.fr/',
    'http://www.exemple.fr:8080/',
  ])('adresse refusée : %s', async (url) => {
    expect(await (await open({ A11Y_PUBLIC_ONLY: '1' })).allowUrl(url)).toBe(false);
  });
});
