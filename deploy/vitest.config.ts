import { defineProject } from 'vitest/config';

// Contrôles rapides des fichiers de déploiement, sans Docker (spec 6.1, §10).
export default defineProject({
  test: {
    name: 'deploy',
    include: ['test/**/*.test.ts'],
    exclude: ['test/**/*.docker.test.ts'],
  },
});
