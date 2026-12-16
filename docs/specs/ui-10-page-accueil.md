# Étape UI.10 : page d'accueil

> Statut : **étape terminée** (15 décembre 2026), spec validée avec les choix du §9. Précisions de la phase de code au §11.

## 1. Rôle

Donner à l'application une vraie page d'accueil, à la racine (`/`) : elle explique à quoi sert AllyTandem, comment il marche et ce qu'il ne fait pas. Elle est **la même pour tout le monde**. La liste des audits passe à l'adresse `/audits`.

À terme, des comptes utilisateurs seront ajoutés et la liste sera dans le compte. Cette étape prépare la séparation entre partie publique et partie personnelle, sans rien construire des comptes.

## 2. État actuel

- `/` est la liste des audits ; `/audits` n'existe pas (404).
- Le nom dans l'en-tête et le lien « Audits » mènent au même endroit.
- L'adresse de la liste est écrite `'/'` en dur dans une vingtaine d'endroits : fils d'Ariane, « Annuler », pages d'erreur, redirections après un envoi.
- Sans dossier de données configuré, la première page affichée est un avertissement technique.

## 3. Adresses et navigation

| Adresse | Avant | Après |
|---|---|---|
| `/` | Liste des audits | Page d'accueil |
| `/audits` | 404 | Liste des audits, inchangée |
| `/audits/nouveau`, `/audits/<id>`… | | Inchangées |

- **En-tête** : le nom « AllyTandem » mène à l'accueil ; « Audits » mène à `/audits` ; « Nouvel audit » ne change pas. Pas de lien « Accueil » en plus : le nom joue ce rôle.
- **Fils d'Ariane** : ils commencent toujours par « Audits », qui mène à `/audits`. On n'ajoute pas « Accueil » devant : l'accueil ne sera pas le parent des audits quand ils seront dans un compte.
- **Retours vers la liste** : « Annuler », « Liste des audits », redirections quand la base est inutilisable et retour après la suppression d'un brouillon (avec son message) mènent à `/audits`.
- **Page introuvable** (adresse inconnue) : le bouton devient « Accueil ». Les écrans « Audit introuvable », « Page ou critère introuvable » et l'erreur imprévue gardent « Liste des audits ».
- L'adresse de la liste est désormais définie **à un seul endroit** (`AUDIT_LIST_HREF`) : le passage dans un compte ne demandera qu'un changement.
- Pas de redirection depuis `/` : un ancien favori ouvre l'accueil, à un clic de la liste.

## 4. Contenu de la page

Reprise du README, réécrite pour quelqu'un qui découvre l'outil dans son navigateur. Le texte ci-dessous est celui de la page.

### 4.1 En-tête

- Titre : **Préparez vos audits RGAA, gardez la décision**
- Présentation : « AllyTandem analyse les pages d'un site, rattache chaque constat à un critère du RGAA 4.1.2 avec sa preuve, et propose un statut pour préremplir la grille d'audit. L'auditeur relit, corrige et décide. »
- Actions : « Voir les audits » (bouton principal, `/audits`) et « Nouvel audit » (bouton secondaire).

Le slogan n'est pas répété : il est déjà dans l'en-tête du site, juste au-dessus.

### 4.2 Encadré d'information

« **Ce n'est pas un audit officiel.** Une grande partie des critères ne peut pas être évaluée automatiquement. Un critère que l'outil n'a pas pu examiner est affiché « non évalué », jamais « conforme ». »

### 4.3 Comment ça marche

Liste numérotée de cinq étapes :

1. **Choisir les pages.** Indiquez les adresses à auditer : une seule page, ou un échantillon de pages d'un même site.
2. **Lancer l'analyse.** Chaque page est ouverte dans un navigateur et examinée : code, contrastes, parcours au clavier, texte agrandi, petit écran… L'avancement s'affiche en direct.
3. **Lire les propositions.** Chaque critère reçoit un statut proposé, avec les constats et leurs preuves : éléments concernés, extraits de code, mesures, captures.
4. **Décider.** Pour chaque critère, reprenez la proposition ou corrigez-la, puis décrivez les non-conformités. Chaque décision est gardée dans un journal.
5. **Conclure.** Une fois tous les critères décidés, obtenez le taux de conformité, le rapport, la grille d'audit officielle et un brouillon de déclaration d'accessibilité. Ils reposent sur vos décisions, jamais sur les propositions de l'outil.

### 4.4 Ce que l'outil vérifie

- Chiffre clé : « **47 critères sur 106** ».
- Trois lignes : « 38 par des contrôles automatiques », « 4 par l'IA, si elle est configurée », « 5 en comparant les pages d'un échantillon ».
- « Les 59 autres se vérifient à la main, dans la même grille. »
- « Un critère examiné par l'outil n'est pas forcément vérifié en entier : aucun problème détecté ne veut pas dire conforme. »
- Partie repliée « Détail par thématique » : un tableau de 13 lignes (thématique, contrôles automatiques, IA, comparaison des pages, à la main), comme dans le README.

### 4.5 La place de l'IA

- « Un modèle de langage peut juger la pertinence des alternatives d'images, des intitulés de liens, du titre de page et des étiquettes de champs. Ses avis sont toujours des propositions à vérifier. »
- « Seuls de courts extraits lui sont envoyés, avec leur contexte proche : jamais la page entière ni les valeurs saisies dans les champs. »
- « L'IA est facultative : elle ne sert que si un fournisseur est configuré, et vous pouvez la désactiver pour chaque audit. »

### 4.6 Pour qui ?

- **Auditeurs** : gagner du temps sur la grille, avec les preuves sous la main.
- **Développeurs** : lancer le même moteur en ligne de commande ou en intégration continue. Lien « Documentation sur GitHub » vers le dépôt.

### 4.7 Ce qui n'est pas repris du README

Installation, prérequis, commandes, variables d'environnement, structure du dépôt, méthode de travail, conventions : ils concernent la personne qui installe ou développe l'outil, déjà servie par le README.

## 5. Présentation

- Style de l'application (UI.0), sobre : pas d'illustration, de dégradé ni d'animation.
- Ordre : en-tête, encadré, étapes, couverture, IA, publics. Un titre de niveau 1, puis un titre de niveau 2 par partie.
- Les cinq étapes sont une vraie liste ordonnée (`ol`), en cartes : une colonne sur petit écran, plusieurs au large. Nouveau composant `StepList` (`ui/`).
- Les deux publics sont deux cartes côte à côte au large, l'une sous l'autre sinon.
- Les autres éléments existent déjà : `PageHeader`, `ButtonLink`, `Notice`, `Card`, `CardGrid`, `KeyFigure`, `DataTable` (lignes empilées sur petit écran).
- À 320 px, rien ne déborde, y compris avec une police plus large (CI sous Linux).
- Titre du document : « AllyTandem : préparer un audit RGAA ».

## 6. Règles

1. **Indépendante des données** : la page ne lit ni la base ni la configuration. Elle s'affiche à l'identique sans dossier de données, sans base ou avec une base illisible.
2. **Statique** : produite à la construction, sans JavaScript propre.
3. **Chiffres justes** : les critères par mode de vérification sont dans un seul fichier de l'application (`server/services/coverage.ts`). Les décomptes (47, 38, 4, 5, 59) en sont calculés, jamais écrits à la main. Un test le compare aux détecteurs réels du moteur, comme pour le README : un détecteur ajouté fait échouer le test tant que la page n'est pas à jour. L'application ne charge pas le moteur lui-même, trop lourd pour ses écrans.
4. **Rien de personnel** : aucun nom d'audit ni décompte. C'est ce qui permettra de la rendre publique.

## 7. Tests

- **Service** : les 106 critères répartis une seule fois chacun ; répartition identique à celle des détecteurs ; décomptes.
- **Composants** : `StepList` (liste ordonnée) ; en-tête (nom vers `/`, « Audits » vers `/audits`).
- **Écran d'accueil** : titre, parties, actions et leurs adresses ; même contenu dans les trois états de la base (remplie, absente, non configurée) ; aucun nom d'audit ; 320 px avec police large.
- **Liste** : tout ce qui était vérifié sur `/` l'est sur `/audits`.
- **Accessibilité** : l'accueil passé au moteur de l'outil, sans constat « non conforme », comme les autres écrans.

**Tests existants modifiés** : ceux qui ouvrent la liste à `/` ou attendent un lien vers `/` (`app`, `ui`, `creation`, `states`, `finish`, `components`, `DataStateNotice`) passent à `/audits`. Seule l'adresse change, sauf pour la page introuvable, dont le bouton change aussi de nom (§3).

## 8. Hors périmètre

- Comptes, connexion, page d'accueil différente selon l'utilisateur.
- Référencement : l'application reste locale et continue de demander à ne pas être indexée.
- Captures d'écran de l'application dans la page, à revoir avec le Jalon Démo.
- Mentions légales et déclaration d'accessibilité d'AllyTandem lui-même : **à prévoir avant toute mise en ligne**.
- Lien courant signalé dans la navigation (`aria-current`) : utile maintenant que l'accueil et la liste sont distincts, mais absent aujourd'hui de toute l'application ; à traiter à part.

## 9. Choix à valider

1. **Textes du §4**, en particulier le titre. *Autre titre possible* : « Un pré-audit RGAA que vous relisez et décidez ».
2. **Détail par thématique replié** (§4.4) : le chiffre suffit à la plupart des visiteurs. *Écarté* : tableau toujours visible (59 numéros sans explication), ou aucun détail.
3. **Pas de redirection** de `/` vers la liste pour un utilisateur qui a déjà des audits : la page reste la même pour tous.
4. **Lien vers GitHub** (§4.6) : le dépôt est public. À retirer si l'application ne doit pas y renvoyer.

## 10. Documentation à mettre à jour en fin d'étape

`docs/plan.md`, « État actuel » de `CLAUDE.md`, section « Application web » du README (accueil et adresse de la liste), et la règle « détecteur ajouté » de `CLAUDE.md`, qui citera aussi `coverage.ts`.

## 11. Précisions de la phase de code

- Les adresses communes (accueil, liste, nouvel audit, dépôt) sont dans `apps/web/src/paths.ts`, utilisé par les écrans et par l'en-tête.
- Les colonnes du détail par thématique ont des noms courts (« Automatique », « IA », « Entre pages », « À la main ») : dans un tableau empilé, un nom de colonne doit tenir dans 7rem.
- Dans les cartes des publics, les verbes s'adressent au lecteur (« Gagnez du temps… », « Lancez le même moteur… »), comme dans les étapes.
