# Image de l'application et de son moteur (spec 6.1, §7). Contexte : racine du dépôt.
FROM node:24.24.0-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS base
ENV NEXT_TELEMETRY_DISABLED=1 PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
WORKDIR /app
RUN corepack enable

# Manifestes seuls : les dépendances ne sont réinstallées que quand ils changent.
FROM base AS manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/core/package.json packages/core/
COPY apps/web/package.json apps/web/
COPY apps/cli/package.json apps/cli/

FROM manifests AS build
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @allytandem/web build && rm -rf apps/web/.next/cache

FROM manifests AS production
RUN pnpm install --frozen-lockfile --prod --filter '@allytandem/web...'

# Sources exécutées par Node (cœur, processus d'audit). Droits de lecture rétablis : ceux des fichiers
# copiés dépendent de la machine, et l'application tourne sous un autre compte.
FROM base AS sources
COPY tsconfig.base.json ./
COPY packages/core packages/core
COPY apps/web apps/web
RUN chmod -R a+rX .

FROM base AS app
# Java du Nu Html Checker.
RUN apt-get update \
  && apt-get install --yes --no-install-recommends openjdk-17-jre-headless \
  && rm -rf /var/lib/apt/lists/*
COPY --from=production /app ./
# Chromium sans interface, à la version fixée par Playwright, avec ses bibliothèques et ses polices.
RUN cd apps/web && ./node_modules/.bin/playwright install --with-deps --only-shell chromium \
  && rm -rf /var/lib/apt/lists/*
COPY --from=sources /app ./
COPY --from=build /app/apps/web/.next apps/web/.next

# Données : seul dossier accessible en écriture, avec /tmp (système de fichiers en lecture seule, compose.yaml).
# Sauvegardes : volume du service `backup`, que l'application n'a pas.
RUN mkdir /data /backups && chown node:node /data /backups
VOLUME /data
USER node
ENV NODE_ENV=production \
  HOME=/tmp \
  A11Y_DATA_DIR=/data \
  A11Y_BACKUP_DIR=/backups \
  A11Y_LLM_CACHE_DIR=/data/llm-cache \
  A11Y_PUBLIC_ONLY=1
# Le processus d'audit est lancé depuis le dossier de l'application.
WORKDIR /app/apps/web
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0", "--port", "3000"]
