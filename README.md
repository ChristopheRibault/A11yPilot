# AllyTandem

**L'audit d'accessibilité, à deux avec l'IA.**

[![AllyTandem CI](https://github.com/ChristopheRibault/AllyTandem/actions/workflows/ci.yml/badge.svg)](https://github.com/ChristopheRibault/AllyTandem/actions/workflows/ci.yml)

Outil d'aide à l'audit d'accessibilité numérique selon le **RGAA 4.1.2** (Référentiel général d'amélioration de l'accessibilité).

Il analyse des pages web (axe-core, sondes dans un navigateur, jugements assistés par IA), rattache chaque constat à un critère du RGAA avec sa preuve, et **propose** un statut par critère et par page pour préremplir la grille d'audit.

> **Ce n'est pas un audit officiel.** L'outil propose, un humain décide. Une grande partie des critères du RGAA ne peut pas être évaluée automatiquement : un critère sans détecteur, ou dont le détecteur a échoué, est affiché « non évalué », jamais « conforme ». Les propositions de l'IA sont toujours à valider.

Publics visés :

- **l'auditeur** : gain de temps, préremplissage de la grille, preuves (sélecteurs, extraits, mesures, captures), relecture et validation des statuts ;
- **le développeur** : le même moteur, en ligne de commande et en intégration continue, avec une vue orientée correctifs.

## Comment ça marche

1. **Choisir les pages** : une adresse, ou un échantillon de pages d'un même site, en ligne de commande ou dans l'application web locale.
2. **Lancer l'analyse** : chaque page est ouverte dans Chromium et examinée par des détecteurs : règles d'axe-core, validation du code, parcours au clavier, agrandissement du texte, fenêtre de 320 px… Si un modèle de langage est configuré, il juge aussi la pertinence des alternatives, des liens, du titre et des étiquettes.
3. **Lire les propositions** : chaque constat est rattaché à un critère, avec sa preuve, et chaque critère reçoit un statut proposé (non conforme, à vérifier, aucun problème détecté, non applicable, non évalué).
4. **Décider** : dans l'application, l'auditeur relit chaque critère, reprend ou corrige la proposition et décrit les non-conformités.
5. **Conclure** : une fois tous les critères décidés, l'application calcule le taux de conformité selon la méthode officielle, puis produit le rapport, la grille d'audit officielle et un brouillon de déclaration d'accessibilité. Ces documents ne contiennent que les décisions de l'auditeur, jamais les propositions de l'outil.

## Critères couverts

**47 critères sur 106** ont au moins un détecteur : 38 par des contrôles automatiques, 4 par l'IA (si elle est configurée) et 5 en comparant les pages d'un échantillon. Les autres se vérifient à la main.

| Thématique                        | Contrôles automatiques               | IA   | Comparaison des pages  | À la main                                                |
| --------------------------------- | ------------------------------------ | ---- | ---------------------- | -------------------------------------------------------- |
| 1. Images                         | 1.1                                  | 1.3  | —                      | 1.2, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9                        |
| 2. Cadres                         | 2.1, 2.2                             | —    | —                      | —                                                        |
| 3. Couleurs                       | 3.2                                  | —    | —                      | 3.1, 3.3                                                 |
| 4. Multimédia                     | 4.3, 4.10                            | —    | —                      | 4.1, 4.2, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.11, 4.12, 4.13 |
| 5. Tableaux                       | 5.2, 5.4, 5.6, 5.7                   | —    | —                      | 5.1, 5.3, 5.5, 5.8                                       |
| 6. Liens                          | 6.2                                  | 6.1  | —                      | —                                                        |
| 7. Scripts                        | 7.1, 7.3                             | —    | —                      | 7.2, 7.4, 7.5                                            |
| 8. Éléments obligatoires          | 8.1, 8.2, 8.3, 8.4, 8.5, 8.8         | 8.6  | —                      | 8.7, 8.9, 8.10                                           |
| 9. Structuration de l’information | 9.1, 9.2, 9.3                        | —    | —                      | 9.4                                                      |
| 10. Présentation de l’information | 10.4, 10.6, 10.7, 10.8, 10.11, 10.12 | —    | —                      | 10.1, 10.2, 10.3, 10.5, 10.9, 10.10, 10.13, 10.14        |
| 11. Formulaires                   | 11.1, 11.9, 11.13                    | 11.2 | 11.3                   | 11.4, 11.5, 11.6, 11.7, 11.8, 11.10, 11.11, 11.12        |
| 12. Navigation                    | 12.7, 12.8, 12.9                     | —    | 12.1, 12.2, 12.4, 12.5 | 12.3, 12.6, 12.10, 12.11                                 |
| 13. Consultation                  | 13.1, 13.2, 13.8, 13.9               | —    | —                      | 13.3, 13.4, 13.5, 13.6, 13.7, 13.10, 13.11, 13.12        |

« Couvert » ne veut pas dire « vérifié en entier » : un détecteur examine souvent une partie seulement du critère. Le détail, critère par critère (détecteur utilisé et ce qu'il vérifie), est dans [`docs/couverture.md`](docs/couverture.md).

## Prérequis

- **Node.js 24** (version fixée dans [`.nvmrc`](.nvmrc) ; l'installation est refusée avec une autre version). Avec nvm : `nvm install 24 && nvm use`.
- **pnpm**, fourni par **Corepack** (livré avec Node 24) à la version fixée dans `package.json` (`packageManager`) :

  ```sh
  corepack enable pnpm
  ```

  Inutile d'installer pnpm globalement : Corepack utilise automatiquement la bonne version dans ce projet.

- **Chromium** pour les tests d'intégration et la ligne de commande, à la version fixée par Playwright (une fois, puis à chaque mise à jour de Playwright) :

  ```sh
  pnpm setup:browsers
  ```

- **Java 11 ou plus** (commande `java`), pour le Nu Html Checker (validation du code, critère 8.2), exécuté en local et jamais via le service en ligne du W3C. Le validateur lui-même (`vnu.jar`) est fourni par la dépendance `vnu-jar` ; son script d'installation, qui téléchargerait un Java, est désactivé (`pnpm-workspace.yaml`). Sans Java, le critère 8.2 reste « non évalué » et les tests d'intégration du validateur échouent. Sur macOS : `brew install openjdk`.

## Installation

Toutes les commandes se lancent à la racine du dépôt :

```sh
pnpm install
```

## Commandes

| Commande                                 | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`                              | Tous les tests (Vitest) : unitaires et intégration                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `pnpm test:unit`                         | Tests unitaires seuls (sans navigateur, instantanés)                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `pnpm test:int`                          | Tests d'intégration seuls (navigateur Chromium, pages de `fixtures/`)                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `pnpm test:watch`                        | Tests en mode surveillance                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `pnpm typecheck`                         | Vérification des types (TypeScript strict)                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `pnpm lint`                              | ESLint (avec règles fondées sur les types) et vérification du formatage (Prettier)                                                                                                                                                                                                                                                                                                                                                                                                            |
| `pnpm a11y-audit <url> [<url>…]`         | Pré-audit d'une page, ou d'un échantillon si plusieurs adresses : résumé en français ; `--json` pour le rapport complet, `--out <dossier>` pour enregistrer les captures de preuve (dossier absent ou vide ; un sous-dossier par page), `--no-ai` pour n'envoyer aucune donnée au modèle de langage, `--ai-budget <dollars>` (plafond de tout l'audit, défaut 0,25 $ par page, au moins 1 $), `--no-cache`, `--data <dossier>` pour enregistrer l'audit (voir plus bas), `--help` pour l'aide |
| `pnpm a11y-audit --plan <fichier.json>`  | Pré-audit d'un échantillon décrit par un plan : `{ "pages": [{ "url": "…", "label": "Accueil", "type": "accueil" }] }` (libellé, type et ensemble `group` facultatifs, 50 pages au plus) ; un échantillon évalue aussi les critères qui se comparent d'une page à l'autre (11.3, 12.1, 12.2, 12.4, 12.5) ; mêmes options                                                                                                                                                                      |
| `pnpm a11y-audit export [<identifiant>]` | Audits enregistrés (`--data <dossier>` ou `A11Y_DATA_DIR`) : liste, ou grille d'audit officielle (ODS) et rapport HTML de l'audit donné, écrits dans `--out <dossier>` (défaut : dossier courant) ; `--grille` ou `--rapport` pour un seul des deux                                                                                                                                                                                                                                           |
| `pnpm web`                               | Application d'audit : construit puis démarre sur http://127.0.0.1:3000 ; lit et crée les audits dans `A11Y_DATA_DIR` (variable d'environnement ou `.env`)                                                                                                                                                                                                                                                                                                                                     |
| `pnpm web:dev`                           | Application en mode développement (rechargement à chaud)                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `pnpm format`                            | Formatage automatique (Prettier)                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `pnpm test:deploy`                       | Image Docker de l'installation en ligne : construite, démarrée derrière Caddy et testée (Docker requis ; ne fait pas partie de `pnpm check`)                                                                                                                                                                                                                                                                                                                                                  |
| `pnpm eval:counter-check`                | Contre-vérification par l'IA (en développement) : estime le coût de la mesure sur le corpus, sans aucun appel. `--run --budget <dollars>` lance la mesure, payante.                                                                                                                                                                                                                                                                                                                           |
| `pnpm check`                             | Typage, lint et tests à la suite : à lancer avant chaque commit. C'est aussi ce que lance l'intégration continue.                                                                                                                                                                                                                                                                                                                                                                             |

## Jugements par IA

Les critères 1.3, 6.1, 8.6 et 11.2 (pertinence des alternatives, liens, titre de page, étiquettes) sont jugés par un modèle de langage dès qu'un fournisseur est configuré par l'environnement ; sans configuration, ou avec `--no-ai`, rien n'est envoyé et ces critères restent « non évalués ». Seuls des extraits partent (alternative, intitulé, étiquette, titre, contexte proche), jamais la page entière ni les valeurs saisies.

| Variable                                        | Rôle                                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------------------- |
| `ANTHROPIC_API_KEY`                             | Clé Anthropic ; suffit à activer l'IA (modèle par défaut `claude-opus-5-5`)     |
| `A11Y_LLM_PROVIDER`                             | `anthropic` ou `openai-compatible` (Mistral, Gemini, Groq, Ollama…)             |
| `A11Y_LLM_MODEL`, `A11Y_LLM_BASE_URL`           | Modèle et adresse du fournisseur (adresse obligatoire en `openai-compatible`)   |
| `A11Y_LLM_API_KEY`, `A11Y_LLM_EFFORT`           | Clé (prioritaire sur `ANTHROPIC_API_KEY`) ; effort Anthropic                    |
| `A11Y_LLM_PRICE_INPUT`, `A11Y_LLM_PRICE_OUTPUT` | Prix en dollars par million de jetons, pour un modèle hors table (Ollama : `0`) |
| `A11Y_LLM_CACHE_DIR`                            | Dossier du cache des réponses (défaut `~/.cache/allytandem/llm`)                |

Ces variables peuvent aussi être placées dans un fichier `.env` (ignoré par git), lu par `pnpm a11y-audit` : copier `.env.example` en `.env` et y mettre la clé. Ne jamais commiter de clé.

Le coût de l'audit est plafonné (`--ai-budget` ; par défaut 0,25 $ par page, au moins 1 $) ; la dépense s'affiche dans le résumé et dans le bloc `ai` du rapport JSON. Les verdicts de l'IA sont toujours « à vérifier ».

## Application web

Indiquer le dossier des données dans `A11Y_DATA_DIR` (variable d'environnement ou `.env`), puis lancer `pnpm web` et ouvrir http://127.0.0.1:3000. La page d'accueil présente l'outil ; la liste des audits est à l'adresse `/audits`. L'application ne s'ouvre qu'en local et n'a pas d'authentification. Elle fonctionne sans JavaScript. Elle suit le thème clair ou sombre du système ; l'interrupteur soleil / lune de l'en-tête permet d'en choisir un.

- **Créer et lancer** : « Nouvel audit » demande le nom, l'auditeur et les pages. Le moteur tourne dans un processus séparé, avec les mêmes détecteurs que la ligne de commande ; l'avancement s'affiche en direct et « Arrêter l'audit » l'interrompt. Un seul audit tourne à la fois.
- **Relire** : chaque page a sa grille des 106 critères, avec des filtres, et chaque critère son écran : constats et preuves, statut final, motif, commentaire, non-conformités (description, recommandation, impact) et journal des décisions. « Reprendre la proposition » préremplit la saisie, jamais avec « conforme » ; rien n'est enregistré avant « Enregistrer ».
- **Joindre des images** : PNG, JPEG ou WebP, 5 Mio au plus, 10 par critère, avec une légende. Elles sont enregistrées aussitôt.
- **Terminer** : quand chaque critère de chaque page auditée a un statut, « Terminer l'audit » donne le taux de conformité et le rapport, à télécharger en HTML ou sous forme de grille officielle (ODS, 20 pages au plus). « Reprendre la relecture » rouvre la saisie.
- **Déclarer** : « Déclaration d'accessibilité » prépare le texte officiel à partir des décisions de l'auditeur et des informations de l'organisme.

## Enregistrement des audits

La ligne de commande et l'application partagent la même base. En ligne de commande, l'audit est enregistré à la fin si un dossier est donné (`--data <dossier>` ou `A11Y_DATA_DIR`) ; `--name <texte>` le nomme, et son identifiant s'affiche sur la sortie d'erreur. `--data` ne se combine pas avec `--out`.

| Dans le dossier des données | Contenu                                                                           |
| --------------------------- | --------------------------------------------------------------------------------- |
| `audits.db`                 | Base SQLite : audits, constats, décisions de l'auditeur et leur journal           |
| `artifacts/<id>/`           | Preuves de l'outil : DOM rendu et capture de chaque page, captures des détecteurs |
| `attachments/<id>/`         | Images jointes par l'auditeur                                                     |
| `logs/`                     | Journal de chaque lancement depuis l'application                                  |

Une version plus récente de l'outil peut mettre la base à jour à l'ouverture ; une version antérieure ne peut alors plus l'ouvrir.

## Mise en ligne privée

Pour partager l'application avec quelques personnes invitées, sur un serveur avec Docker : mot de passe par invité, HTTPS, adresses internes refusées aux audits, sauvegarde chaque nuit. Le [guide de déploiement](docs/deploiement.md) explique comment installer, mettre à jour, sauvegarder et restaurer. Ce n'est pas prévu pour une ouverture au public.

## Structure

```
AllyTandem/
├── apps/
│   ├── cli/               Ligne de commande a11y-audit
│   └── web/               Application d'audit (Next.js) : src/app (écrans), src/server (accès à la base,
│                          services indépendants de Next, lancement et déroulé du processus de travail),
│                          src/worker (script du processus de travail), src/ui (design system), test (intégration)
├── packages/
│   └── core/              Moteur d'audit
│       └── src/
│           ├── artifacts/     Entrepôt des fichiers de preuve (captures) : mémoire ou dossier local
│           ├── aggregate/     Agrégateur : exécutions des détecteurs → verdicts proposés par critère
│           ├── collect/       Collecteur : ouverture d'une page et instantané (DOM, capture…)
│           ├── engine/        Moteur standard partagé par la CLI et l'application : détecteurs, configuration de l'IA
│           ├── detectors/     Détecteurs dynamiques : keyboard (parcours au clavier, 12.9 et 7.3),
│           │                  skip-link (lien d'évitement, 12.7), reflow (défilement à 320 px, 10.11),
│           │                  focus-visible (prise de focus visible, 10.7),
│           │                  text-fit (texte à 200 %, 10.4, et espacement du texte, 10.12),
│           │                  new-window (13.2), orientation (13.9), autoplay (son automatique, 4.10),
│           │                  focus-tool et frames (outils de page communs) ;
│           │                  statiques : axe (axe-core et sa correspondance RGAA),
│           │                  html-checks (contrôles maison), nu-html (Nu Html Checker),
│           │                  dom-inventory (« non applicable ») ;
│           │                  ai/extract : extraits des éléments à juger par l'IA (images, liens, champs,
│           │                  contexte de la page) ; ai/text : détecteurs IA 1.3, 6.1, 8.6, 11.2
│           │                  (consignes, demande, conversion des verdicts en constats) ;
│           │                  sample/site-consistency : détecteur d'échantillon 11.3, 12.1, 12.2, 12.4, 12.5
│           │                  (relevé sur chaque page, comparaison des pages)
│           ├── counter-check/ Deuxième avis de l'IA sur les constats à vérifier (en cours, pas encore branché)
│           ├── backup/        Sauvegardes de l'installation en ligne : archives, restauration, chaque nuit
│           ├── llm/           Passerelle LLM : clients Anthropic et compatible OpenAI, client factice,
│           │                  réponse validée par Zod, nouvelles tentatives, plafond de coût,
│           │                  cache des réponses (mémoire ou fichiers)
│           ├── model/         Constats, preuves, détecteurs, exécutions (schémas Zod)
│           ├── orchestrate/   Orchestrateur : collecte, détecteurs isolés (statiques puis dynamiques,
│           │                  page neuve pour chaque dynamique), agrégation d'une page
│           ├── referential/   Référentiel RGAA 4.1.2 officiel et son chargement
│           ├── report/        Rapports JSON d'une page et d'un échantillon (formats versionnés)
│           ├── sample/        Audit de plusieurs pages : plan d'audit, pages l'une après l'autre,
│           │                  détecteurs d'échantillon, verdict de l'échantillon par critère
│           ├── store/         Persistance SQLite : schéma et migrations, enregistrement et relecture
│           │                  d'un audit, statuts finaux et journal des décisions
│           └── test-support/  Outils de test (harnais navigateur : serveur des fixtures, openFixture,
│                              useDetectorContext ; serveur HTTP qui imite un fournisseur LLM)
├── deploy/                Installation en ligne : image Docker, Caddy, service de sauvegarde, leurs tests
├── fixtures/
│   └── pages/             Pages HTML servies en local aux tests d'intégration (un dossier par famille)
└── docs/
    ├── deploiement.md     Guide de mise en ligne privée : installer, mettre à jour, sauvegarder, restaurer
    ├── couverture.md      Les 106 critères, leurs détecteurs et ce qu'ils vérifient
    ├── plan.md            Plan de travail et avancement
    ├── architecture.md    Architecture cible, modèle de données, règles de gestion
    ├── rgaa-tools-matrix.md  Étude des outils possibles par critère
    └── specs/             Une spécification par étape
```

## Méthode de travail

Le développement suit [`docs/plan.md`](docs/plan.md), une étape à la fois, en TDD :

1. **Spécification** de l'étape dans `docs/specs/` ;
2. **Fixtures et tests**, qui doivent d'abord échouer pour la bonne raison ;
3. **Code** minimal qui les fait passer, puis remaniement.

Chaque phase est relue et validée avant de passer à la suivante. Les tests n'appellent jamais le réseau (ni site distant ni fournisseur d'IA) : le harnais navigateur bloque toute requête hors du serveur local des fixtures.

## Conventions

- Dépendances en **versions exactes** (pas de `^` ni de `latest`) : la version de chaque outil de détection est enregistrée avec ses résultats.
- Documentation, specs et messages en français ; code et identifiants en anglais.

## Licence et crédits

- Code sous licence [MIT](LICENSE).
- Le référentiel **RGAA 4.1.2** (critères, tests et références) provient du dépôt officiel de la DINUM, [DISIC/accessibilite.numerique.gouv.fr](https://github.com/DISIC/accessibilite.numerique.gouv.fr), publié sous [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/). Il est intégré sans modification ; sa provenance exacte est consignée dans [`SOURCE.md`](packages/core/src/referential/data/rgaa-4.1.2/SOURCE.md).
- Les analyses automatiques s'appuient sur [axe-core](https://github.com/dequelabs/axe-core) de Deque Systems (licence MPL-2.0), utilisé comme dépendance sans modification.
- Cet outil n'est ni produit ni approuvé par la DINUM.
