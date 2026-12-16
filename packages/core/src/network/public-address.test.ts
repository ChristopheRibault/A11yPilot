import { describe, expect, it } from 'vitest';
import { isPublicAddress } from './index.ts';

// Adresses que l'audit peut joindre (spec 6.1, §5.2). Fonction pure : aucune connexion.

describe('isPublicAddress', () => {
  it.each(['8.8.8.8', '20.30.40.50', '172.15.0.1', '172.32.0.1', '100.63.0.1', '192.167.1.1'])(
    'IPv4 publique : %s',
    (address) => {
      expect(isPublicAddress(address)).toBe(true);
    },
  );

  it.each(['2a01:e0a::1', '2606:4700::1111'])('IPv6 publique : %s', (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });

  it.each([
    ['machine locale', '127.0.0.1'],
    ['machine locale, autre adresse', '127.8.9.10'],
    ['« cette machine »', '0.0.0.0'],
    ['réseau privé 10', '10.0.0.5'],
    ['réseau privé 172.16, début', '172.16.0.1'],
    ['réseau privé 172.16, fin', '172.31.255.254'],
    ['réseau privé 192.168', '192.168.1.1'],
    ['opérateur (CGNAT)', '100.64.0.1'],
    ['lien local, secrets du serveur', '169.254.169.254'],
    ['protocoles IETF', '192.0.0.8'],
    ['documentation', '203.0.113.7'],
    ['bancs d’essai', '198.18.0.1'],
    ['multidiffusion', '224.0.0.1'],
    ['réservée', '240.0.0.1'],
    ['diffusion', '255.255.255.255'],
  ])('IPv4 refusée, %s : %s', (_case, address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each([
    ['machine locale', '::1'],
    ['indéfinie', '::'],
    ['réseau privé', 'fd12:3456::1'],
    ['lien local', 'fe80::1'],
    ['multidiffusion', 'ff02::1'],
    ['documentation', '2001:db8::1'],
    ['IPv4 dans IPv6', '::ffff:127.0.0.1'],
    ['IPv4 dans IPv6, en hexadécimal', '::ffff:a00:5'],
    ['traduction d’IPv4 (NAT64)', '64:ff9b::a00:5'],
    ['IPv4 par 6to4', '2002:a00:5::1'],
    ['IPv4 par Teredo', '2001:0:a00:5::1'],
  ])('IPv6 refusée, %s : %s', (_case, address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(['', 'localhost', 'exemple.fr', '300.1.1.1'])('pas une adresse IP : « %s »', (text) => {
    expect(isPublicAddress(text)).toBe(false);
  });
});
