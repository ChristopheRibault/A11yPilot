# A11yPilot

**L'audit d'accessibilité, augmenté par l'IA.**

[![A11yPilot CI](https://github.com/ChristopheRibault/A11Y_audit/actions/workflows/ci.yml/badge.svg)](https://github.com/ChristopheRibault/A11Y_audit/actions/workflows/ci.yml)

Outil d'aide à l'audit d'accessibilité numérique selon le **RGAA 4.1.2** (Référentiel général d'amélioration de l'accessibilité).

Il analyse des pages web (axe-core, sondes dans un navigateur, jugements assistés par IA), rattache chaque constat à un critère du RGAA avec sa preuve, et **propose** un statut par critère et par page pour préremplir la grille d'audit.

> **Ce n'est pas un audit officiel.** L'outil propose, un humain décide. Une grande partie des critères du RGAA ne peut pas être évaluée automatiquement : un critère sans détecteur, ou dont le détecteur a échoué, est affiché « non évalué », jamais « conforme ». Les propositions de l'IA sont toujours à valider.

Publics visés :

- **l'auditeur** : gain de temps, préremplissage de la grille, preuves (sélecteurs, extraits, mesures, captures), relecture et validation des statuts ;
- **le développeur** : le même moteur, en ligne de commande et en intégration continue, avec une vue orientée correctifs.

## État d'avancement

**En développement.** Une première version fonctionne de bout en bout en ligne de commande : `pnpm a11y-audit <url>` analyse une page avec axe-core, le Nu Html Checker (validation du code, exécuté en local) des contrôles maison (doctype, champ étiqueté par son seul placeholder) un parcours de la page au clavier (pièges, éléments jamais atteints ; captures enregistrées avec `--out`) et un contrôle du lien d'évitement (présence, fonctionnement, visibilité au focus) et une mesure du défilement horizontal dans une fenêtre de 320 px (éléments responsables désignés, capture enregistrée avec `--out`) et une vérification de la prise de focus visible (captures avec et sans focus comparées, éléments cachés sous un bandeau fixé signalés) et une simulation du texte agrandi à 200 % et des espacements de texte agrandis (textes coupés ou qui débordent de leur boîte) et trois sondes rapides (nouvelle fenêtre ouverte sans action, contenu masqué ou pivoté selon l'orientation, son lancé automatiquement), et propose un statut pour chacun des 106 critères (résumé en français, ou rapport complet avec `--json`). 38 critères sont couverts pour l'instant (5 autres reçoivent des constats indicatifs) ; un inventaire de la page propose « non applicable » pour les images, cadres, médias, tableaux, liens et formulaires absents ; les autres critères restent « non évalués ». Installation : voir [Prérequis](#prérequis).

Quand un fournisseur de modèle de langage est configuré (Anthropic ou compatible OpenAI : Mistral, Ollama…), l'outil fait aussi juger la pertinence des alternatives d'images, des intitulés de liens, du titre de page et des étiquettes de champs (critères 1.3, 6.1, 8.6, 11.2 : 42 critères couverts en tout). Seuls des extraits sont envoyés, avec leur contexte et celui du site, jamais le reste de la page (valeurs saisies, paramètres d'adresse, contenu masqué) ; le coût est plafonné, les réponses sont mises en cache, et `--no-ai` supprime tout envoi. Les jugements de l'IA sont toujours des propositions « à vérifier ». Plusieurs pages d'un même site peuvent être auditées en une commande (plusieurs adresses, ou un plan avec libellés et types de pages : `--plan`) : chaque critère reçoit alors un statut pour l'échantillon (non conforme dès qu'une page l'est, non applicable seulement s'il l'est partout), en plus du statut par page. Sur un échantillon, l'outil compare aussi les pages entre elles : deux systèmes de navigation au moins, menus à la même place, accès au plan du site et à la recherche identiques, étiquettes cohérentes pour des champs de même fonction (47 critères couverts avec l'IA). Un audit peut être enregistré dans une base locale (`--data <dossier>`) avec ses preuves. Une application web locale (`pnpm web`) en affiche la liste et la vue d'ensemble de chacun, et permet de créer un audit (nom, auditeur, pages) puis de lancer le moteur, avec l'avancement en direct ; ses écrans sont eux-mêmes passés au moteur de l'outil, sans constat « non conforme ». L'auditeur y relit ensuite chaque page dans une grille préremplie : il reprend la proposition de l'outil en un clic ou la corrige, pose le statut de chaque critère, décrit les non-conformités, et chaque décision est journalisée. Chaque constat s'y déplie avec ses preuves (sélecteurs, extraits, mesures, captures), et l'auditeur peut joindre ses propres captures à un critère. Une fois tous les critères décidés, l'auditeur termine l'audit : l'application calcule alors le taux de conformité selon la méthode officielle (jamais à partir des propositions de l'outil) et présente un rapport tiré de ses seules décisions. À partir d'un audit terminé, elle prépare aussi un brouillon de déclaration d'accessibilité au format officiel, que l'organisme relit et publie. Prochaine étape : les rapports (grille d'audit officielle, HTML). La qualité des jugements de l'IA sera mesurée plus tard, à partir des décisions de relecture.

Le plan de travail et l'avancement détaillé sont dans [`docs/plan.md`](docs/plan.md).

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
| `A11Y_LLM_CACHE_DIR`                            | Dossier du cache des réponses (défaut `~/.cache/a11ypilot/llm`)                 |

Ces variables peuvent aussi être placées dans un fichier `.env` (ignoré par git), lu par `pnpm a11y-audit` : copier `.env.example` en `.env` et y mettre la clé. Ne jamais commiter de clé.

## Enregistrement des audits

Avec `--data <dossier>` (ou la variable `A11Y_DATA_DIR`), l'audit est enregistré à la fin dans `<dossier>/audits.db` (base SQLite, ouverte par `node:sqlite`, sans dépendance) et ses preuves dans `<dossier>/artifacts/<id>/` : DOM rendu et capture pleine page de chaque page (`page-1/snapshot/`), captures des détecteurs. `--name <texte>` nomme l'audit. L'identifiant s'affiche sur la sortie d'erreur (« Audit enregistré : … »). Sans dossier de données, rien n'est enregistré ; `--data` ne se combine pas avec `--out`. La base garde aussi les décisions de l'auditeur (statut final par page et par critère, journal en ajout seul), qu'écrira l'interface de relecture.

L'application (`pnpm web`) lit la même base : liste des audits et vue d'ensemble de chacun (pages, propositions de l'outil, avancement). Elle permet aussi de créer un audit (« Nouvel audit » : nom, auditeur, pages de l'échantillon), de le modifier tant qu'il n'est pas lancé, puis de lancer le moteur : un processus Node séparé audite les pages avec les mêmes détecteurs que la CLI (IA comprise si elle est configurée, sauf case « Ne pas utiliser l'IA »), l'avancement s'affiche en direct, et l'audit passe « À relire » à la fin. Un seul audit tourne à la fois ; « Arrêter l'audit » l'interrompt. Le dossier et la base sont créés au premier brouillon ; le journal de chaque lancement est dans `<A11Y_DATA_DIR>/logs/`. Chromium (`pnpm setup:browsers`) et Java sont requis comme pour la CLI. L'application ne s'ouvre qu'en local (127.0.0.1, sans authentification). Pour un audit « À relire », chaque page auditée a sa grille (les 106 critères par thématique, filtres par statut final et par proposition) et chaque critère son écran de saisie : proposition de l'outil (constats regroupés par règle), statut final (conforme, non conforme, non applicable, non testé), motif, commentaire, non-conformités (description, recommandation, impact, facile à corriger) et journal des décisions. « Reprendre la proposition » préremplit la saisie (jamais « conforme ») ; rien n'est enregistré avant « Enregistrer ». Chaque constat se déplie avec toutes ses preuves (sélecteur, extrait HTML affiché en texte, mesure, capture de l'outil) ; la grille donne la capture pleine page, le DOM rendu (en texte) et les constats rattachés à aucun critère. L'auditeur peut joindre à un critère ses propres images (PNG, JPEG ou WebP, 5 Mio au plus, 10 par critère, légende obligatoire), enregistrées aussitôt dans `<A11Y_DATA_DIR>/attachments/` et supprimables définitivement. Tout fonctionne sans JavaScript. Quand chaque critère de chaque page auditée a un statut, « Terminer l'audit » donne le taux de conformité selon la méthode officielle (taux global, taux de chaque page, taux moyen, niveau ; arrondi vers le bas à une décimale) et un rapport consultable (`/audits/<id>/rapport`) tiré des seules décisions de l'auditeur ; « Reprendre la relecture » rouvre la saisie. « Déclaration d'accessibilité » (`/audits/<id>/declaration`) prépare alors le texte officiel : l'auditeur saisit l'organisme, le contact et l'environnement de test, le reste vient de ses décisions ; le fichier HTML se télécharge une fois les champs obligatoires remplis. La base passe en version 6 à la première ouverture ; une version antérieure de l'outil ne peut plus l'ouvrir.

Le coût de l'audit est plafonné (`--ai-budget` ; par défaut 0,25 $ par page, au moins 1 $) ; la dépense s'affiche dans le résumé et dans le bloc `ai` du rapport JSON. Les verdicts de l'IA sont toujours « à vérifier ».

## Structure

```
A11yPilot/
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
├── fixtures/
│   └── pages/             Pages HTML servies en local aux tests d'intégration (un dossier par famille)
└── docs/
    ├── plan.md            Plan de travail et avancement
    ├── architecture.md    Architecture cible, modèle de données, règles de gestion
    ├── rgaa-tools-matrix.md  Critères RGAA × outils de détection
    └── specs/             Une spécification par étape
```

D'autres paquets seront ajoutés au fil du plan.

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
