# Plan de travail

> Document vivant : on coche une étape quand ses trois phases ont été validées.
> Méthode (rappel, détail dans `CLAUDE.md`) : pour chaque étape, **spec → PAUSE → fixtures + tests rouges → PAUSE → code vert + remaniement → PAUSE**.
> Une étape = une brique assez petite pour être relue en une fois.

## Logique de l'ordre

L'ordre demandé (automatique → dynamique → IA → agrégation et rapports → web) est respecté, avec un aménagement :
une **tranche verticale minimale** est construite dès la phase 1 (collecteur + axe-core + agrégation d'une page + CLI JSON).
Sans elle, aucun détecteur ne serait utilisable de bout en bout avant la phase 4. L'agrégateur minimal ne fait que
la règle « jamais conforme par défaut » sur une seule page ; l'agrégation complète (multi-pages, taux, persistance, rapports) reste en phase 4.

À chaque fin de phase : un **jalon** vérifiable à la main (commande à lancer, résultat attendu).

---

## Phase 0 : fondations

- [x] **0.1 Socle du monorepo**
  pnpm workspace, TypeScript strict, Vitest, lint/format, `.gitignore`, scripts `test`, `typecheck`, `lint`. Un seul paquet au départ : `packages/core`.
  Tests : un test trivial passe ; `pnpm test`, `pnpm typecheck` et `pnpm lint` fonctionnent depuis la racine.
  À décider dans la spec : ESLint + Prettier ou Biome ; types partagés dans `core` jusqu'à ce que le web en ait besoin (création de `packages/shared` repoussée).

- [x] **0.2 Modèle de constats et de détecteurs**
  Types et schémas Zod : `Finding`, `Level`, `ProposedStatus`, `Evidence`, `Detector`, `DetectorContext`, `DetectorResult`, `DetectorRun`.
  Tests : fixtures JSON valides et invalides (constat sans preuve refusé, niveau inconnu refusé…).
  À décider dans la spec : un constat porte un seul critère (une règle liée à deux critères produit deux constats) ou une liste ; ajout de `ruleId` et du test RGAA (`1.1.1`) facultatif.

- [x] **0.3 Référentiel RGAA 4.1.2**
  Les 106 critères (id, thématique, intitulé officiel, tests), versionnés, chargés depuis la source officielle ; tri des identifiants.
  Tests : 106 critères, 13 thématiques, effectifs par thématique, tri (`1.10` après `1.9`), critère inconnu refusé.

- [x] **0.4 Intégration continue** *(ajoutée en fin de phase 0)*
  Workflow GitHub Actions à la racine du dépôt (`.github/`) : Node de `.nvmrc`, pnpm de `packageManager`, `pnpm install --frozen-lockfile`, `pnpm check`. Actions épinglées par empreinte, Dependabot pour les actions.
  Vérification : actionlint, simulation dans un clone neuf, exécution ✅ sur `main` et ❌ sur une branche cassée volontairement.

## Phase 1 : critères automatiques (axe-core et outils statiques)

- [x] **1.1 Harnais de test navigateur**
  Serveur HTTP local des fixtures, navigateur Playwright partagé entre les tests, utilitaire « ouvrir une fixture ».
  Tests : une fixture est servie et son titre est lu.

- [x] **1.2 Collecteur**
  Ouvre une URL, attend le chargement, produit un instantané : URL finale, DOM rendu, doctype, langue, titre, capture.
  Tests : fixtures (avec et sans doctype…), erreurs propres (404, délai dépassé, page inaccessible).

- [x] **1.3 Détecteur axe-core**
  Exécution d'axe (version figée, traduction française), `violations` → `certain`, `incomplete` → `review`, correspondance règle → critères (plusieurs critères possibles), règle non rattachée → `?`, nombre d'éléments par règle plafonné.
  Tests unitaires sur résultats axe enregistrés en JSON ; tests d'intégration sur les règles déjà rattachées.

- [x] **1.4 Agrégateur minimal (une page)**
  Constats + couverture déclarée + exécutions des détecteurs → un verdict proposé par critère (règles 2, 4, 7 et 8 de l'architecture).
  Tests unitaires purs : critère sans détecteur → `non_evalue` ; détecteur en échec → `non_evalue` ; `certain` → `non_conforme` ; `review`/`ai` → `a_verifier` ; couvert sans constat → `aucun_probleme_detecte` ; élément concerné absent de la page → `non_applicable` (décidé, règles exactes à fixer dans la spec).

- [x] **1.5 Orchestrateur et CLI minimale**
  Collecte, lancement isolé des détecteurs (un échec n'arrête pas les autres, il est enregistré), agrégation ; `a11y-audit <url> --json`. Création de `apps/cli`.
  Tests : orchestrateur avec détecteurs factices (dont un qui plante) ; CLI sur une fixture.
  **→ Premier résultat utilisable de bout en bout.**

- [x] **1.6 Cartographie axe-core complète**
  Vérifier les identifiants de règles contre la version installée ; rattacher les 46 règles restantes (voir la matrice) ; décider du sort des règles `best-practice`.
  Tests : une fixture par règle (ou par groupe de règles), et un test qui échoue si une règle de la version installée n'est ni rattachée ni explicitement ignorée.

- [x] **1.7 Contrôles maison statiques**
  Doctype (8.1), champ avec placeholder seul (11.1), puis autres contrôles déterministes repérés en route.
  Inventaire du DOM (images, cadres, médias, formulaires, tableaux…) : seule source des propositions « non applicable » (décidé en 1.4 : les règles axe `inapplicable` ne suffisent pas seules, ex. vidéo intégrée par `iframe`).
  Tests : fixtures positives et négatives.

- [x] **1.8 Nu Html Checker (8.2)**
  Adaptateur + correspondance message → critère. Exécution locale uniquement (décidé) : Java ou conteneur, à choisir dans la spec. Le service en ligne du W3C est exclu (il recevrait le HTML des sites audités).
  Tests : sorties du validateur enregistrées (unitaires) ; une fixture invalide (intégration, si le validateur local est disponible).

**Jalon A** : `a11y-audit <url> --json` sur les fixtures et sur une page W3C « Before » ; comparer avec les défauts documentés par le W3C.
Fait le 8 décembre 2026 (accueil « Before » et « After » de la démo W3C BAD) : « Before » → 1.1, 3.2, 6.2, 8.1, 8.3, 11.1 non conformes, 8.2, 9.1, 9.2 à vérifier ; « After » → aucun non conforme, 3.2 (contrastes non calculables), 8.2 (doctype HTML 4.01) et 9.2 (page sans zones) à vérifier. Retour : message distinct quand la page n'a pas de doctype (nu-html).

## Phase 2 : tests dynamiques

- [x] **2.1 Socle des détecteurs dynamiques** (spec : `docs/specs/2.1-socle-dynamique.md`)
  Accès à la page vivante, ordre (statique avant dynamique), remise à zéro de l'état entre sondes, captures de preuve via un `ArtifactStore` local.
  Tests : un détecteur dynamique factice reçoit une page propre ; sa capture est enregistrée.

- [x] **2.2 Parcours clavier : pièges (12.9) et éléments non atteints (7.3)** (spec : `docs/specs/2.2-parcours-clavier.md`)
  Séparer le parcours (navigateur) de l'analyse (pure, testée sur parcours enregistrés).
  Fixtures : piège, boucle de focus, page saine, **modale légitime** (faux positif à éviter).

- [x] **2.3 Lien d'évitement (12.7)** (spec : `docs/specs/2.3-lien-evitement.md`)
  Présence parmi les premiers éléments atteints, cible existante, focus déplacé.

- [x] **2.4 Reflow à 320 px (10.11)** (spec : `docs/specs/2.4-reflow-320.md`)
  Défilement horizontal mesuré ; exceptions (tableau de données, image, code) signalées en `review`.

- [x] **2.5 Focus visible (10.7)** *(nouveau)* (spec : `docs/specs/2.5-focus-visible.md`)
  Comparaison des styles ou captures avant/après focus ; toujours `review`.

- [x] **2.6 Zoom texte 200 % (10.4) et espacement du texte (10.12)** *(nouveau)* (spec : `docs/specs/2.6-zoom-espacement.md`)
  Fenêtre de 640 px et feuille d'espacement du WCAG ; texte coupé ou qui déborde de sa boîte → `review`.

- [x] **2.7 Sondes rapides** *(facultatif)* : nouvelle fenêtre sans action (13.2), orientation (13.9), son automatique (4.10). (spec : `docs/specs/2.7-sondes-rapides.md`)
  Fenêtres ouvertes au chargement (`certain`) ou à la prise de focus ; texte masqué ou contenu pivoté selon l'orientation ; son de plus de 3 s demandé sans action, sans contrôle natif.

- [x] **2.8 Corrections du Jalon B** (spec : `docs/specs/2.8-corrections-jalon-b.md`)
  Zoom : élément absent avant et débordement horizontal visible ignorés ; focus visible : comparaison de la fenêtre entière si la zone ne change pas, élément recouvert par un bandeau fixé ; zoom et espacement : fin des transitions attendue, excédent ramené au texte visible.
- [x] **2.9 Contrôles natifs à plusieurs arrêts** (spec : `docs/specs/2.9-controles-natifs.md`, 15 décembre 2026) : faux piège au clavier sur les champs de date et les lecteurs audio ou vidéo, parcours de `focus-visible` et `new-window` interrompus ; révélé par le formulaire de la 5.6.
- [x] **2.10 Sites qui limitent les visites** (spec : `docs/specs/2.10-limitation-visites.md`) : attendre puis ralentir après une erreur 429 ; `autoplay` ne recharge plus la page.
- [x] **2.11 Corrections du Jalon D** (spec : `docs/specs/2.11-corrections-jalon-d.md`) : fausse boucle au clavier quand le focus est posé au chargement (12.9), bouton d'évitement (12.7), points de diaporama pris pour un menu (12.2).

**Jalon B** : audit d'une page réelle avec sondes dynamiques ; relire chaque constat dynamique pour estimer les faux positifs.
Fait le 9 décembre 2026 sur l'accueil de cnil.fr, service-public.fr et de la démo Deque « Mars » (info.gouv.fr refuse les clients automatisés : 403, non contourné). Tous les détecteurs réussissent ; 21 à 29 s par page, dont 6,5 à 7 s pour `focus-visible`. Aucun constat de `keyboard`, `new-window`, `orientation`, `autoplay` sur les sites publics.
- **Mars** (inaccessible à dessein) : constats justes (page non adaptative à 320 px, focus invisible, liens du carrousel masqués qui prennent le focus, pas de lien d'évitement, boîtes de hauteur fixe avec les espacements), sauf 10.4 (voir plus bas).
- **10.7** : cnil.fr, 1 constat juste (le lien d'évitement prend le focus derrière la barre de menu). service-public.fr, 16 constats sans défaut réel de style : tuiles à lien étendu (`::before` qui couvre la carte, contour dessiné au-delà des 32 px de la zone comparée) et éléments recouverts par le bandeau de cookies fixé en bas de l'écran.
- **10.4** : 0 constat juste sur 14 hors Mars. Faux positifs : étiquettes masquées à dessein (1 × 1 px) qui n'apparaissent qu'à 640 px (la condition « au moins 2 × 2 px » retirée en 2.6 était utile : l'élément n'existe pas avant la transformation) ; bouton icône dont l'intitulé est coupé à dessein, présent seulement dans la mise en page mobile ; carrousels (piste coupée en largeur) ; débordements horizontaux `visible` (la page défile, cas du 10.11, y compris les 322 px de Mars) et de 2 à 5 px.
- **10.12** : 1 constat (8 px, pied de page de service-public.fr), à juger ; Mars : justes.
- **Après 2.8** (nouvel audit des trois pages) : 10.4 passe de 11 à 3 constats sur cnil.fr (2 carrousels, hors correction ; 1 faux positif nouveau, voir ci-dessous), de 4 à 2 sur service-public.fr (8 et 16 px), de 3 à 0 sur Mars. 10.7 : plus aucune tuile « sans changement » sur service-public.fr ; 26 éléments `focus-covered` sous le bandeau de cookies, qui est nommé. cnil.fr : le lien d'évitement est `focus-covered` sous la barre fixée (constat juste gardé, motif désormais nommé) ; « Mon compte » est presque entièrement caché par le bouton flottant « Besoin d'aide » (juste). Mars : constats inchangés. Coût de la comparaison de la fenêtre entière : 1,4 s sur Mars (11 éléments sans changement).
- **Faux positif révélé par ce nouvel audit (10.4)** : l'en-tête de cnil.fr, fixé à 640 px, « déborde » de 298 px. Cause : la mesure tombait en pleine transition CSS (menu en cours de repli), et `scrollHeight` compte les entrées du menu laissées en `visibility: hidden`. Corrigé par le §9 de la spec 2.8 : fin des transitions attendue (2 s au plus), excédent ramené au texte visible.
- **Après le §9** : 10.4 : 2 constats sur cnil.fr (les deux carrousels), 0 sur service-public.fr, 0 sur Mars. 10.12 : 0 sur service-public.fr (les 8 px venaient d'une marge, pas du texte) ; Mars : 7 constats (6 blocs d'offres coupés, justes ; « MarsCommuter », 5 px, à juger). Les 6 constats de 16 px sur la barre de navigation de Mars, jugés justes plus haut, étaient faux : le texte tient dans sa boîte, seul le remplissage du lien dépasse (vérifié sur capture).

## Phase 3 : jugement par IA

- [x] **3.1 Passerelle LLM** (spec : `docs/specs/3.1-passerelle-llm.md`)
  Interface `LlmClient`, fournisseurs Anthropic et compatible OpenAI, réponse validée par Zod, nouvelle tentative, plafond de coût, client factice pour les tests.
  Tests : uniquement avec le client factice (réponse valide, JSON invalide, délai dépassé, budget atteint).

- [x] **3.2 Cache LLM** (spec : `docs/specs/3.2-cache-llm.md`)
  Clé = extrait + prompt + modèle ; stockage fichier en local.

- [x] **3.3 Extraction des éléments à juger** (spec : `docs/specs/3.3-extraction-elements.md`)
  Images (alt, nom de fichier, contexte), liens et leur contexte, champs et étiquettes, titre de page ; uniquement des extraits.
  Tests : fixtures HTML → extraits attendus ; vérification qu'aucun contenu hors extraits n'est envoyé.

- [x] **3.4 Détecteurs IA sur le texte** (spec : `docs/specs/3.4-detecteurs-ia-texte.md`) : 1.3, 6.1, 8.6, 11.2 ; branchement dans la CLI (`--no-ai`, plafond de coût, cache).
  Tests de contrat avec le client factice.

- [ ] **3.5 Vision** *(plus tard)* : 1.2, 1.8, 3.1, 10.9, 10.10.

**Jalon C** (version légère, 10 décembre 2026) : essai de l'IA sur la page « Before » de la démo W3C, comparé au rapport W3C (spec 3.4, §14). La comparaison complète avec un auditeur sur les sites du Jalon B est reportée avec l'évaluation de la qualité (voir « Après la phase 5 »).

## Phase 4 : agrégation complète et persistance

- [x] **4.1 Audit de plusieurs pages** (spec : `docs/specs/4.1-audit-multi-pages.md`) : plan d'audit (adresses ou fichier `--plan`), pages auditées l'une après l'autre, verdict de l'échantillon par critère, rapport d'échantillon.
- [x] **4.2 Critères inter-pages** (spec : `docs/specs/4.2-criteres-inter-pages.md`) : 11.3, 12.1, 12.2, 12.4, 12.5 par comparaison des pages de l'échantillon (nouveau détecteur d'échantillon) ; 12.3 reporté (vérifier les liens du plan du site demande de visiter chacun) (séparés de la 4.1 à la validation de sa spec, 10 décembre 2026).
- [x] **4.3 Persistance SQLite** (spec : `docs/specs/4.3-persistance-sqlite.md`) : `AuditRepository`, `ArtifactStore`, journal `DECISION`. Indispensable avant l'interface de relecture.

Les rapports (d'abord 4.4) sont reportés en 5.6 (décision du 10 décembre 2026 ; étape renumérotée 5.7 le 14 décembre 2026) : tant que l'auditeur ne peut pas finir l'audit dans l'interface, une grille ou un rapport seraient surtout remplis de critères « non testés ». Le Jalon D passe en fin de phase 5.

Le taux de conformité, d'abord prévu en 4.3, est reporté en 5.5 (décision du 10 décembre 2026) : avec surtout des critères « à vérifier », un taux tiré des propositions de l'outil, même présenté comme un plafond, donnerait l'impression d'un audit. Il ne sera calculé que sur un audit dont tous les critères ont un statut final décidé par l'auditeur.

## Phase 5 : application d'audit (dans l'esprit d'Ara, préremplie par le moteur)

Décidé le 10 décembre 2026 : une application d'audit inspirée du fonctionnement d'[Ara](https://ara.numerique.gouv.fr/) (outil de la DINUM, code sous licence MIT : création d'un audit, échantillon, saisie par page et par critère, rapport), avec en plus le **préremplissage** de chaque critère par le moteur : statut proposé, constats rédigés en brouillon, captures. L'auditeur reprend, corrige ou écarte ; lui seul pose le statut. Inspiration du fonctionnement, pas de l'apparence (le DSFR est réservé aux sites de l'État). Audit des **106 critères** seulement (pas de types « rapide » ni « complémentaire ») ; pas de page d'éléments transverses (ils sont déjà analysés sur chaque page) ; rapport consultable dans l'application, sans lien public. API dans Next (Server Actions, Route Handlers) au-dessus d'une couche de services indépendante de Next ; moteur exécuté dans un processus de travail, jamais dans une requête.

- [x] **5.1 Socle de l'application** (spec : `docs/specs/5.1-socle-application.md`) : application Next.js locale (`apps/web`, `pnpm web`), couche de services indépendante de Next, accès à la base (`A11Y_DATA_DIR`, quatre états), design system maison (CSS Modules et CSS natif, jetons vérifiés par contraste), liste des audits et vue d'ensemble d'un audit ; écrans passés au moteur de l'outil : aucun constat. Reste : écran d'erreur d'une base corrompue en cours de lecture (§13 de la spec).
- [x] **5.2 Création d'un audit et lancement du moteur** (spec : `docs/specs/5.2-creation-lancement-audit.md`) : démarche (nom, auditeur), échantillon de pages, processus de travail local (port `JobRunner`), avancement page par page, schéma de base en version 2 (état de l'audit : brouillon, en cours, à relire, terminé).
- [x] **5.3 Grille de saisie préremplie** (spec : `docs/specs/5.3-grille-saisie.md`) : par page et par critère, statut (C, NC, NA, non testé), commentaires, non-conformités (description, impact pour l'utilisateur : mineur, majeur, bloquant ; facile à corriger) ; propositions de l'outil affichées et reprises en un clic ; journal des décisions.
- [x] **5.4 Preuves** (spec : `docs/specs/5.4-preuves.md`) : détail des constats et de leurs preuves, captures de l'outil et instantané de la page (DOM servi en texte), constats hors grille, images ajoutées par l'auditeur (base en version 4).
- [x] **5.5 Fin d'audit, taux de conformité et rapport consultable** (spec : `docs/specs/5.5-taux-conformite.md`) : « Terminer l'audit » (possible quand chaque critère de chaque page auditée a un statut final) et « Reprendre la relecture » ; taux global, taux par page, taux moyen et niveau de conformité selon la méthode officielle, calculés **seulement** sur des statuts finaux complets (sinon aucun taux, avec le nombre de critères restant à décider) ; jamais stocké ; rapport consultable dans l'application, tiré des seules décisions de l'auditeur (point ouvert n° 4). Base en version 5 (`audit.finished_at`).
### Interface pour la démo (priorité, décidée le 14 décembre 2026)

Le produit est complet de la création de l'audit au rapport ; avant la suite de la phase 5, on prépare une démonstration en travaillant l'apparence de l'application, **une page à la fois**. Direction : style **sobre et épuré** ; le bleu de l'en-tête (`--color-header-bg`, `#1b2a4a`) est gardé, d'autres couleurs ne sont ajoutées qu'au besoin, page après page. Pas de changement de comportement ni de texte sans le dire.

Méthode de chaque étape (même rythme spec → tests → code, en plus court) :

- spec `docs/specs/ui-<n>-<page>.md` : état actuel (capture), défauts relevés, maquette décrite, jetons et composants touchés ;
- tests : nouveaux jetons vérifiés par contraste (`tokens.test.ts`), composants modifiés dans `components.test.tsx`, tests d'intégration de l'écran inchangés ou adaptés (signalés), écran repassé au moteur de l'outil (aucun constat certain) ;
- vérification visuelle : captures avant et après, à 1280 px et à 320 px.

Étapes :

- [x] **UI.0 Socle visuel commun** (spec : `docs/specs/ui-0-socle-visuel.md`) : à faire en premier, car toutes les pages en héritent. Mise en page et largeur de lecture, en-tête et pied de page, typographie et titres, boutons (principal, secondaire, action destructrice), champs de formulaire, tableaux, encadrés et messages, fil d'Ariane, étiquettes de statut.
- [x] **UI.1 Liste des audits** (spec : `docs/specs/ui-1-liste-audits.md`) (`/`) : tableau des audits, accès à « Nouvel audit », état vide.
- [x] **UI.2 Nouvel audit et modification** (spec : `docs/specs/ui-2-formulaire-audit.md`) (`/audits/nouveau`, `/audits/<id>/modifier`) : formulaire (nom, auditeur, IA, pages de l'échantillon), ajout de page, erreurs de saisie.
- [x] **UI.3 Suppression d'un brouillon** (spec : `docs/specs/ui-3-suppression-brouillon.md`) (`/audits/<id>/supprimer`) : écran de confirmation.
- [x] **UI.4 Vue d'ensemble d'un audit** (`/audits/<id>`, spec : `docs/specs/ui-4-vue-ensemble.md`) : informations, actions selon l'état, avancement en direct, section « Fin d'audit » et taux, propositions de l'outil, pages de l'échantillon, message d'action refusée.
- [x] **UI.5 Grille d'une page** (`/audits/<id>/pages/<page-n>`, spec : `docs/specs/ui-5-grille-page.md`) : preuves de la page, filtres, 106 critères par thématique.
- [x] **UI.6 Écran d'un critère** (`…/criteres/<n.m>`, spec : `docs/specs/ui-6-ecran-critere.md`) : proposition et constats dépliables, saisie (statut, motif, commentaire, non-conformités), images de l'auditeur, journal, précédent et suivant.
- [x] **UI.7 Constats hors grille** (`…/hors-grille`, spec : `docs/specs/ui-7-hors-grille.md`).
- [x] **UI.8 Rapport d'audit** (`/audits/<id>/rapport`, spec : `docs/specs/ui-8-rapport.md`).
- [x] **UI.9 Pages d'état** (spec : `docs/specs/ui-9-pages-etat.md`) : page introuvable (404), base non configurée, absente ou illisible, erreur imprévue.
- [x] **UI.10 Page d'accueil** (`/`, spec : `docs/specs/ui-10-page-accueil.md`) : présentation de l'outil, la même pour tous ; la liste des audits passe à `/audits`. Prépare les comptes utilisateurs.
- [x] **UI.11 Mode sombre** (spec : `docs/specs/ui-11-mode-sombre.md`) : apparence du système par défaut, ou choix clair / sombre dans l'en-tête ; chaque couleur vérifiée par contraste dans les deux modes ; version sombre du logo.

**Jalon Démo** : scénario de démonstration déroulé de bout en bout (création, lancement, relecture, fin d'audit, rapport) sur un site d'essai, captures à l'appui.

- [x] **5.6 Brouillon de déclaration d'accessibilité** (spec : `docs/specs/5.6-declaration-accessibilite.md` ; découpé de la 5.5 le 14 décembre 2026) : formulaire des informations propres à l'organisme (contact, schéma pluriannuel, environnement de test, technologies), texte généré selon le modèle officiel à partir de l'audit terminé (taux, niveau, non-conformités, pages, outils, date ; relevé dans la spec 5.5, §11), export (point ouvert n° 5).
- [x] **5.7 Rapports et exports** (ex-4.4) : grille d'audit officielle et rapport HTML, tirés de la base, depuis l'interface et la CLI (point ouvert n° 5). Relevé le 10 décembre 2026 sur le modèle officiel (`accessibilite.numerique.gouv.fr/doc/rgaa4.1.2.modele-de-grille-d-audit.ods`, SHA-256 `ba0c5be8…552260`) : format **ODS** (pas XLSX), Licence Ouverte 2.0 (citer la source, ne pas suggérer de caution officielle) ; feuilles « Mode_d'emploi », « Échantillon » (date, auditeur, contexte, site ; n° de page, titre, URL), « Critères », « Synthèse », « BaseDeCalcul », P01 à P20 ; colonnes des pages : Thématique, Critère, Recommandation, Statut (liste C, NC, NA, NT), Dérogation (N ou D), Modifications à apporter, Commentaires en cas de dérogations ; 20 pages exactement (moins : feuilles inutilisées à passer en NA ; plus : feuilles et formules à ajouter) ; la synthèse n'affiche le taux qu'une fois qu'il ne reste aucun NT (taux moyen : moyenne des pages hors pages entièrement NA, arrondie à une décimale). Piste : remplir le modèle officiel (statut final, sinon NT ; constats de l'outil dans « Modifications à apporter ») plutôt que produire un fichier maison ; LibreOffice doit recalculer les formules à l'ouverture (à vérifier).
  - [x] Lot 1, grille officielle (spec : `docs/specs/5.7-rapports-exports.md`) : téléchargement depuis le rapport, `a11y-audit export`.
  - [x] Lot 2, rapport HTML autonome : téléchargement depuis le rapport, `a11y-audit export --rapport`.

**Jalon D** : audit complet d'un petit site (5 pages) relu dans l'interface, grille exportée et ouverte dans LibreOffice (recalcul de la synthèse, jamais vérifié jusqu'ici). Audit lancé le 16 décembre 2026 (5 pages, IA comprise, 6 min, 0,16 $, aucun détecteur en échec) ; trois constats faux trouvés et corrigés (2.11), audit relancé. Reste la relecture par le développeur, puis la grille dans LibreOffice.

## Phase 6 : mise en ligne

- [ ] **6.1 Mise en ligne privée** (spec : `docs/specs/6.1-mise-en-ligne-privee.md`) : quelques invités, un seul serveur avec Docker, SQLite gardé ; mot de passe par invité, adresses internes refusées, sauvegardes. Le Jalon D est à faire avant d'inviter quelqu'un.
  - [x] Lot 1, sécurité du moteur : filtre de sortie (`A11Y_PUBLIC_ONLY`), bac à sable et environnement réduit de Chromium.
  - [x] Lot 2, image Docker et accès : `deploy/`, `pnpm test:deploy`.
  - [x] Lot 3, sauvegardes (service `backup`) et guide `docs/deploiement.md`.
  - [ ] Mise en ligne : **reportée** le 17 décembre 2026. Le produit est d'abord amélioré puis présenté ; la mise en ligne, payante, sera décidée selon les avis.

## Phase 7 : une IA qui vérifie et couvre plus de critères

Décidée le 16 décembre 2026 ; passée avant la mise en ligne le 17 décembre 2026. Aujourd'hui, l'IA répond une fois à partir d'extraits de texte ; elle ne voit pas la page et ne peut rien y essayer.

- [ ] **7.1 Contre-vérification des constats** (spec : `docs/specs/7.1-contre-verification.md`) : l'IA reprend les constats « à vérifier », regroupés par règle, avec quelques actions permises (Tab, capture, lecture d'un élément). Elle ajoute un avis (« confirmé », « probablement une erreur de l'outil », « indécis ») et sa preuve ; elle ne supprime aucun constat et ne décide d'aucun statut. Premier essai : les trois constats faux du Jalon D, qu'elle doit retrouver.
  - [x] Lot 1, moteur : images dans la passerelle, dossiers des règles d'une page, avis (pas encore branché).
  - [ ] Lot 2, mesure : règles des pages comparées, corpus, `pnpm eval:counter-check` ; décision de continuer. Code en place ; restent la mesure (payante, avec accord) et le réglage des consignes.
  - [ ] Lot 3, usage : option d'envoi de captures, enregistrement, affichage.
- [ ] **7.2 Plus de critères couverts** : critères aujourd'hui « non évalués » qui demandent de voir la page ou d'y agir. Commencer par classer ces critères selon ce que l'IA peut apporter. Reprend l'étape 3.5 (Vision) et les familles 2.2, 11.9, 5.5.

À régler avant la première spec :

- **Données** : envoyer des captures change la règle « extraits seulement » ; à décider, et à annoncer aux utilisateurs.
- **Sécurité** : une page peut contenir du texte destiné à manipuler l'IA ; actions limitées, jamais d'envoi de formulaire.
- **Mesure** : précision et rappel sur les décisions de relecture (évaluation ci-dessous), avant d'afficher un avis à l'auditeur. Le cas le plus grave est un vrai défaut écarté à tort.

Règle gardée : une erreur qui revient se corrige dans le code, gratuit et toujours identique ; l'IA sert à la repérer.

## Après la phase 5

- [ ] **Évaluation de la qualité de l'IA et familles suivantes** (ancienne 3.4 bis, reportée le 10 décembre 2026 pour avoir d'abord un outil complet) : corpus annoté issu des décisions de relecture (5.3) ; script hors CI de précision et de rappel par critère, à remesurer à chaque changement de consigne ou de modèle. Pistes notées en 3.4 : image-lien jugée au seul 6.1 (éviter le double signalement 1.3 / 6.1), pertinence du titre de page (désaccord avec le rapport W3C). Puis familles 2.2, 11.9, 5.5.

## Plus tard

Mode serveur (PostgreSQL, API, BullMQ, comptes), serveur MCP, moteurs tiers (Asqatasun, IBM equal-access), extension navigateur.
