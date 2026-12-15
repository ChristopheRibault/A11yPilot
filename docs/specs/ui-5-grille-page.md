# Étape UI.5 : grille d'une page

> Statut : **étape terminée** (14 décembre 2026) : toutes les recommandations retenues (sommaire en haut, lien sur l'intitulé). Corrigée le 15 décembre 2026 : ligne entière cliquable, intitulés raccourcis sur écran étroit (§8).

## 1. Rôle

La grille (`/audits/<id>/pages/<page-n>`) est l'écran de travail de l'auditeur : il y revient après chaque critère. Elle doit permettre de **repérer vite ce qui reste à décider**, de **savoir ce que l'outil propose** et d'**ouvrir un critère** en un clic, sans se perdre dans les 106 lignes.

Écran concerné : `app/audits/[id]/pages/[pageId]/page.tsx`. Le comportement reste le même (filtres en `GET` sans JavaScript, lecture seule hors de l'état « à relire », liens vers les preuves de la page et les constats hors grille) ; seule la présentation change, sauf choix contraire au §4.

## 2. État actuel (captures du 14 décembre 2026, après UI.4)

Fil d'Ariane, titre « Grille : Accueil », liste de définitions (adresse, avancement), section « Preuves de la page » (liste à puces de trois liens), cadre « Filtrer les critères » (deux listes déroulantes l'une sous l'autre, bouton « Filtrer »), « 106 critères affichés sur 106 », puis treize sections : titre « Thématique 1 : Images » et tableau légendé « Critères de la thématique 1 : Images » (Critère, Intitulé, Proposition, Constats, Statut final, Images).

**Défauts relevés :**
1. **Écran très long** (≈ 10 000 px à 1280 px, 23 000 px à 320 px), sans sommaire : pour atteindre la thématique 11, il faut faire défiler tout le reste.
2. **Le statut final ne ressort pas** : c'est l'information décidée par l'auditeur, mais elle est en texte ordinaire (« Non testé » partout), alors que la proposition de l'outil a une étiquette colorée.
3. **Titres en double** : « Thématique 1 : Images » puis la légende « Critères de la thématique 1 : Images » juste dessous.
4. **Colonnes qui changent d'une thématique à l'autre** : chaque tableau calcule ses largeurs ; « Statut final » passe sur deux lignes dans certains, l'étiquette « Non conforme » se coupe en deux.
5. **Colonne « Images » presque toujours vide**.
6. **Lien du critère trop petit** : seul le numéro (« 1.1 ») est un lien ; l'intitulé, plus facile à viser, ne l'est pas.
7. **Filtres encombrants** : le cadre occupe la hauteur d'un écran ; pas de moyen simple de revenir à « tous ».
8. **Preuves en liste à puces** au-dessus des filtres : elles repoussent la grille sous la ligne de flottaison.
9. **En-tête pauvre** : adresse et avancement en liste de définitions, sans barre de progression ; « Grille : » répété dans le titre ; la lecture seule est une phrase ordinaire.
10. **Illisible à 320 px** : six colonnes, mots coupés lettre par lettre.

## 3. Suggestions

### 3.1 En-tête (recommandé)

`PageHeader` : titre « Page 1 · Accueil » (même libellé que la carte de la vue d'ensemble, UI.4), ligne secondaire « adresse · type », puis « 12 / 106 critères décidés » et la barre de progression. Fil d'Ariane inchangé. Lecture seule : encadré `info` « Audit terminé : la grille est en lecture seule. ».
- Titre du document : « Grille : Accueil » gardé (repère dans les onglets).

### 3.2 Navigation entre les pages (recommandé)

Sous l'en-tête, « Page précédente » et « Page suivante » (pages auditées de l'échantillon seulement, dans l'ordre du plan), comme la navigation entre critères (5.3). L'auditeur relit souvent page après page sans repasser par la vue d'ensemble.

### 3.3 Barre d'outils compacte (recommandé)

Une seule carte sous l'en-tête :
- **filtres sur une ligne** (au-delà de 48rem) : « Statut final », « Proposition de l'outil », « Filtrer », et un lien « Tout afficher » quand un filtre est actif ; « 106 critères affichés sur 106 » à côté, en zone de statut ;
- **preuves** sur une ligne dessous : « Preuves de la page : Capture pleine page (PNG) · DOM rendu (texte) · Constats hors grille (1) », liens sans puces.

### 3.4 Sommaire des thématiques (recommandé)

Avant les tableaux, une navigation « Thématiques » : treize liens vers les sections (« 1. Images — 0 / 9 décidés »), sur plusieurs colonnes au large, repliée (`details`) à 320 px. Chaque section se termine par « Retour au sommaire ».
- *Alternative* : sommaire fixe sur le côté au défilement. Plus pratique au large, mais demande du CSS délicat (position collante) et disparaît à 320 px ; écartée pour l'instant.

### 3.5 Tableaux

- **Titre unique** : le titre de section devient « 1. Images » avec « 0 / 9 décidés » en ligne secondaire ; la légende du tableau reste (nom du tableau pour les technologies d'assistance) mais masquée visuellement.
- **Colonnes fixes**, mêmes largeurs dans les treize tableaux (`table-layout: fixed`) : Critère, Intitulé (la plus large), Proposition, Constats, Statut final.
- **Statut final en étiquette pleine** (décision de l'auditeur) : Conforme `success`, Non conforme `danger`, Non applicable `neutral` ; « Non testé » en texte secondaire, sans étiquette, pour que les critères décidés ressortent.
- **Étiquettes jamais coupées** (pas de retour à la ligne dans une étiquette).
- **Lien sur l'intitulé** : l'intitulé du critère est le lien vers l'écran du critère ; le numéro reste l'en-tête de ligne.
  - *Alternative* : garder le lien sur le numéro, agrandi à 44 px. Cible plus petite, intitulé non cliquable.
- **Colonne « Images » supprimée** : le nombre d'images de l'auditeur s'affiche sous le statut final (« 2 images »), seulement s'il y en a.

### 3.6 Affichage étroit

Sous 40rem, lignes empilées (`stackOnNarrow`, UI.1) : numéro et intitulé, puis « Proposition », « Constats », « Statut final » avec leur nom devant.

## 4. Choix retenus

1. En-tête « Page n · titre » avec barre de progression, lecture seule en encadré (§3.1).
2. Navigation « Page précédente / suivante » (§3.2).
3. Barre d'outils compacte, filtres sur une ligne, « Tout afficher » (§3.3).
4. Sommaire des thématiques en haut (§3.4).
5. Lien sur l'intitulé (§3.5).
6. Statut final en étiquette pleine, « Non testé » en texte secondaire (§3.5).
7. Colonne « Images » remplacée par une mention sous le statut final (§3.5).

## 5. Conception

### 5.1 Service (`getPageGrid`)

- `page` reçoit `heading` (« Page 1 · Accueil », « Page 3 » quand le titre est l'adresse ; `pageHeading`, désormais dans `format.ts`, commun avec la vue d'ensemble) et `typeLabel`.
- `progress` (`decided`, `total`, libellé « 2 critères décidés sur 106 ») remplace `decidedLabel`.
- Thématique : `anchor` (`thematique-1`), `decided`, `total` et `progressLabel` (« 2 / 9 décidés ») comptés sur toute la thématique, filtres non compris.
- Ligne : `attachmentLabel` (« 1 image », « 2 images », `null` sans image).
- `filtered` (un filtre restreint la grille) et `resetHref` (grille sans filtre).
- `previousPage` et `nextPage` : `{ heading, href }` des pages auditées voisines dans l'ordre du plan (pages non auditables sautées), `null` en bout de liste ; lus dans `getAuditReport`.

### 5.2 Écran

- **En-tête** (`PageHeader`) : titre « Page 1 · Accueil » ; dessous, « adresse · type », libellé d'avancement et barre. Titre du document « Grille : Accueil » et fil d'Ariane inchangés.
- Audit terminé : encadré `info` « Audit terminé : la grille est en lecture seule. ».
- **Pages voisines** : navigation « Pages de l'échantillon », liens en forme de bouton secondaire « Page précédente : Page 1 · Accueil », « Page suivante : Page 3 » ; absente pour un échantillon d'une page.
- **Carte d'outils** : filtres sur une ligne (`InlineFields`), « Filtrer », « Tout afficher » (lien en forme de bouton, filtre actif seulement), nombre de critères affichés en zone de statut ; dessous, « Preuves de la page : Capture pleine page (PNG) · DOM rendu (texte) · Constats hors grille (n) » (région nommée par « Preuves de la page »).
- **Sommaire** : navigation « Thématiques » (titre de niveau 2), liste en colonnes (`ColumnList`), un lien par thématique affichée (« 1. Images » et son avancement) vers sa section.
- **Thématiques** : section `thematique-n`, titre « 1. Images », avancement en ligne secondaire, tableau (légende masquée, colonnes fixes : Critère 5,5rem (5rem avant le §9), Intitulé, Proposition 13rem, Constats 9rem, Statut final 10rem ; lignes empilées sous 40rem), « Retour au sommaire ».
- **Ligne** : numéro en en-tête de ligne, intitulé en lien vers le critère, proposition (`StatusTag`), constats, statut final (`FinalStatusTag`) suivi de « 2 images » s'il y en a.

### 5.3 Composants `ui/`

- `FinalStatusTag` : Conforme `success`, Non conforme `danger`, Non applicable `neutral` en étiquette pleine ; « Non testé » en texte secondaire.
- `DataTable` : `hiddenCaption` (légende en `visually-hidden`), `width` par colonne (`colgroup`, disposition fixe `data-fixed`).
- `InlineFields` : champs et boutons sur une ligne, alignés en bas, qui passent à la ligne au besoin.
- `ColumnList` : liste sans puces en colonnes de 16rem.
- `Tag` : jamais coupée sur deux lignes (`white-space: nowrap`).

## 6. Tests

- Unitaires : `getPageGrid` (titre et type de la page, avancement chiffré, avancement par thématique avec et sans filtre, filtre actif et adresse « Tout afficher », pages voisines avec page non auditable sautée, mention des images) ; composants `FinalStatusTag`, `DataTable` (légende masquée, largeurs), `InlineFields`, `ColumnList`.
- Intégration : titre, adresse et type, avancement, pages voisines, sommaire (13 liens, avancement, retour au sommaire), légende masquée, lignes sans colonne « Images », lien sur l'intitulé, « Tout afficher » ; 320 px sans débordement.
- Écran repassé au moteur de l'outil (tests existants) : aucun constat `certain`.

## 7. Ajustements de la phase de code

1. Avancement de la page : « 2 critères décidés sur 106 » (même libellé que la vue d'ensemble) au lieu de « 12 / 106 critères décidés ».
2. Sommaire non replié à 320 px : un repli selon la largeur demanderait du JavaScript ; les treize liens tiennent sur une colonne.
3. Avancement par thématique accordé sur le nombre décidé : « 0 / 9 décidé », « 2 / 9 décidés » (comme « 0 critère décidé »).
4. « Tout afficher » en lien à l'apparence d'un bouton secondaire : un lien texte s'alignait mal avec le bouton « Filtrer ».
5. Tests existants modifiés en plus de ceux prévus (signalés) : `review.test.ts` (`page` reçoit `heading` et `typeLabel`, `progress` remplace `decidedLabel`, `attachmentLabel` dans la ligne complète), `ui/structure.test.ts` (27 composants au lieu de 24), `review.int.test.ts` (titre de niveau 1 « Page 1 · Accueil », lignes sans colonne « Images », lien sur l'intitulé), `evidence.int.test.ts` (plus de colonne « Images », « 1 image » sous le statut final).

## 8. Corrections après relecture (15 décembre 2026)

Deux remarques du développeur : toute la ligne doit être cliquable, pas seulement l'intitulé ; sur écran étroit, les intitulés prennent trop de lignes.

### 8.1 Ligne entière cliquable

- Composant `RowLink` : un vrai lien, un seul par ligne, dont la zone cliquable est étendue à toute la ligne par la feuille de style (`::after` positionné sur la ligne). L'intitulé reste le nom du lien ; le numéro reste l'en-tête de ligne.
- Au survol : fond de la ligne et intitulé souligné. Au focus : cadre autour de la ligne entière. Sans survol ni focus, l'intitulé garde la couleur des liens, sans soulignement.
- *Écarté* : un clic géré en JavaScript sur la ligne. Elle ne serait ni atteignable au clavier, ni annoncée comme un lien, ni ouvrable dans un nouvel onglet, et ne marcherait pas sans JavaScript.
- Inconvénient accepté : le texte d'une ligne ne se sélectionne plus facilement à la souris.

### 8.2 Intitulés raccourcis sur écran étroit

- Sous 40rem : deux lignes au plus, puis des points de suspension (`line-clamp`). Écran large : intitulé toujours entier.
- Intitulé entier au survol de la ligne **et au focus du lien** (clavier), déplié sur place : les lignes suivantes descendent.
- Le texte entier reste dans la page : les lecteurs d'écran le lisent en entier, sans `aria-label` ni `title`.
- Lignes empilées : le nom de colonne « Intitulé » n'est plus repris devant la cellule (option `unlabelled` d'une colonne de `DataTable`) ; l'intitulé occupe toute la largeur.
- Limite : un écran tactile n'a pas de survol ; l'intitulé entier se lit sur l'écran du critère.

### 8.3 Tests

- Unitaires : `RowLink` (lien, texte complet, aucun nom de remplacement), `DataTable` (colonne `unlabelled`).
- Intégration : à 1280 et 320 px, sans JavaScript, le lien recouvre les cinq cellules et un clic dans le coin de la ligne ouvre le critère ; chaque ligne mène à son critère ; à 320 px, deux lignes au plus, texte entier au survol et au focus, nom du lien complet ; rien de coupé à 1280 px.
- Test existant modifié (signalé) : `ui/structure.test.ts` (28 composants au lieu de 27).

### 8.4 Largeurs intermédiaires

Défaut signalé par le développeur : les quatre autres colonnes ont une largeur fixe (37rem au total), l'intitulé absorbait seul le rétrécissement (0 px à 641 px, 112 px à 768 px).

- **Au-delà de 64rem** : tableau en colonnes, inchangé.
- **De 40 à 64rem** : numéro et intitulé (entier) sur toute la largeur ; dessous, proposition, constats et statut final côte à côte, chacun sous le nom de sa colonne (`stackOnNarrow="medium"` de `DataTable`).
- **Jusqu'à 40rem** : lignes empilées, inchangées.
- *Écarté* : des largeurs en pourcentage. Les étiquettes ne se coupent pas (« Aucun problème détecté ») ; à 641 px, l'intitulé resterait trop étroit.
- Tests : à 641, 768, 900, 1024, 1025 et 1280 px, chaque intitulé a au moins 20rem de large et rien ne déborde ; ligne entière cliquable vérifiée aussi à 768 px.

## 9. Police large (15 décembre 2026)

Défaut révélé par l'intégration continue : avec la police du système d'Ubuntu, plus large que celle de macOS, l'étiquette « Aucun problème détecté » dépassait de sa colonne (au-delà de 64rem) et faisait défiler la page à 320 px. Un utilisateur sous Linux, ou qui impose sa police, avait le même défaut.

- **Règle** : une étiquette reste sur une ligne tant que la place suffit. Dans un tableau à colonnes fixes ou à lignes empilées, elle passe à la ligne plutôt que de déborder (`--tag-white-space`, posée par `DataTable`, lue par `Tag`). Ailleurs, rien ne change.
- Colonne « Critère » : 5,5rem au lieu de 5rem, son nom était coupé (« Critèr / e »).
- *Écarté* : élargir la colonne « Proposition ». L'intitulé passerait sous 20rem à 1025 px, et une police encore plus large déborderait quand même.
- *Écarté* : embarquer une police. Le défaut resterait pour qui impose la sienne.
- **Tests** : `useWideFont` impose Verdana ou DejaVu Sans (mêmes largeurs). Les écrans à 320 px et les six largeurs du §8.4 sont vérifiés avec la police du système et avec cette police.
