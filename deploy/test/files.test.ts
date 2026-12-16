import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Fichiers de déploiement (spec 6.1, §4, §6 à §8) : versions figées, secrets hors de git et de l'image.

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const path = (name: string) => `${ROOT}${name}`;
const read = (name: string) => readFileSync(path(name), 'utf8');

describe('versions figées (spec 6.1, §7)', () => {
  /** Images extérieures citées ; les étapes internes du Dockerfile ne comptent pas. */
  const images = () => {
    const dockerfile = read('deploy/Dockerfile');
    const stages = new Set(
      [...dockerfile.matchAll(/^FROM \S+ AS (\S+)/gim)].map(([, name]) => name),
    );
    return [
      ...[...dockerfile.matchAll(/^FROM (\S+)/gim)].map(([, image]) => image ?? ''),
      ...[...read('deploy/compose.yaml').matchAll(/^\s+image: (\S+)/gm)].map(
        ([, image]) => image ?? '',
      ),
    ].filter((image) => !stages.has(image) && !image.startsWith('allytandem'));
  };

  it('chaque image extérieure : version précise et empreinte', () => {
    expect(images().length).toBeGreaterThanOrEqual(2);
    for (const image of images())
      expect(image).toMatch(/:\d+\.\d+\.\d+[\w.-]*@sha256:[0-9a-f]{64}$/);
  });

  it('Node : même version majeure que .nvmrc', () => {
    const major = /^v?(\d+)/.exec(read('.nvmrc').trim())?.[1];
    expect(images().find((image) => image.startsWith('node:'))).toMatch(
      new RegExp(`^node:${major}\\.`),
    );
  });

  it('dépendances du fichier de verrouillage, Chromium installé par Playwright', () => {
    const dockerfile = read('deploy/Dockerfile');
    expect(dockerfile).toContain('pnpm install --frozen-lockfile');
    expect(dockerfile).toMatch(/playwright install[^\n]* chromium/);
  });
});

describe('secrets (spec 6.1, §7 et §8)', () => {
  it('.dockerignore : ni secrets, ni données, ni dépôt git, ni dépendances locales', () => {
    const lines = read('.dockerignore').split('\n');
    for (const entry of [
      '**/.env*',
      '**/invites',
      'DevData',
      '.git',
      '**/node_modules',
      '**/.next',
    ])
      expect(lines, entry).toContain(entry);
  });

  it.each(['deploy/.env', 'deploy/invites'])('%s : ignoré par git', (name) => {
    // `git check-ignore` échoue si le fichier ne serait pas ignoré.
    const ignored = execFileSync('git', ['check-ignore', '--no-index', name], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    expect(ignored.trim()).toBe(name);
  });

  it('modèles à copier : domaine et clé présents, sans valeur secrète', () => {
    const env = read('deploy/.env.example');
    expect(env).toMatch(/^A11Y_DOMAIN=audit\.exemple\.fr$/m);
    expect(env).toMatch(/^ANTHROPIC_API_KEY=$/m);
    expect(existsSync(path('deploy/invites.example'))).toBe(true);
    expect(read('deploy/invites.example')).not.toMatch(/^\s*[^#\s].*\$2[aby]\$/m);
  });
});

describe('bac à sable de Chromium (spec 6.1, §6)', () => {
  it('profil de sécurité : tout refusé par défaut, espaces de noms permis', () => {
    const profile = JSON.parse(read('deploy/seccomp-chromium.json')) as {
      defaultAction: string;
      syscalls: { names?: string[]; action: string; includes?: { caps?: string[] } }[];
    };
    expect(profile.defaultAction).toBe('SCMP_ACT_ERRNO');
    const allowed = new Set(
      profile.syscalls
        .filter(({ action, includes }) => action === 'SCMP_ACT_ALLOW' && !includes?.caps?.length)
        .flatMap(({ names }) => names ?? []),
    );
    for (const name of ['clone', 'setns', 'unshare']) expect(allowed, name).toContain(name);
    for (const name of ['mount', 'reboot', 'init_module'])
      expect(allowed, name).not.toContain(name);
  });
});

describe('sauvegardes (spec 6.1, §16.2)', () => {
  /** Bloc d'un service de compose.yaml (deux espaces de retrait). */
  const service = (name: string) =>
    new RegExp(`^  ${name}:\\n((?:    .*\\n|\\n)+)`, 'm').exec(read('deploy/compose.yaml'))?.[1] ??
    '';

  it('service `backup` : ni réseau, ni clé de l’IA, système de fichiers en lecture seule', () => {
    const backup = service('backup');
    expect(backup).toMatch(/^\s+network_mode: none$/m);
    expect(backup).not.toMatch(/env_file|ports:/);
    expect(backup).toMatch(/^\s+read_only: true$/m);
    expect(backup).toMatch(/cap_drop: \[ALL\]/);
    expect(backup).toContain('- backups:/backups');
  });

  it('l’application ne voit pas les sauvegardes', () => {
    expect(service('app')).toContain('- data:/data');
    expect(service('app')).not.toContain('backups');
  });
});

describe('guide de déploiement (spec 6.1, §11)', () => {
  const guide = () => read('docs/deploiement.md');

  it.each([
    'Installer',
    'Mettre à jour',
    'Ajouter ou retirer un invité',
    'Sauvegarder',
    'Copier les sauvegardes hors du serveur',
    'Restaurer',
  ])('section « %s »', (title) => {
    expect(guide().split('\n')).toContain(`## ${title}`);
  });

  it('chaque fichier du dépôt cité existe', () => {
    const cited = [...guide().matchAll(/\bdeploy\/[\w.-]+/g)].map(([name]) => name);
    expect(cited).toContain('deploy/compose.yaml');
    // Créés sur le serveur à partir de leur modèle.
    const created = new Set(['deploy/.env', 'deploy/invites']);
    for (const name of cited)
      if (!created.has(name)) expect(existsSync(path(name)), name).toBe(true);
  });

  it('cité par le README', () => {
    expect(read('README.md')).toContain('(docs/deploiement.md)');
  });
});
