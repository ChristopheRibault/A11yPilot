import { defineConfig } from 'vitest/config';

// Image réelle, construite et démarrée (spec 6.1, §10) : demande Docker, donc hors de `pnpm check`.
// Lancement : `pnpm test:deploy`.
export default defineConfig({
  test: {
    name: 'deploy-docker',
    root: import.meta.dirname,
    include: ['test/**/*.docker.test.ts'],
    testTimeout: 180_000,
    // Première construction de l'image : téléchargements compris.
    hookTimeout: 1_200_000,
  },
});
