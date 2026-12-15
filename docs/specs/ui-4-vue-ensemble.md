# Étape UI.4 : vue d'ensemble d'un audit

> Statut : **étape terminée** (14 décembre 2026) : toutes les recommandations retenues (cartes pour les pages, étiquettes pour les propositions).

## 1. Rôle

La vue d'ensemble (`/audits/<id>`) est l'écran central d'un audit : on y arrive depuis la liste, on y revient entre deux pages relues. Elle doit dire d'un coup d'œil **où en est l'audit** et **quoi faire ensuite** : lancer un brouillon, suivre un audit en cours, relire les pages, terminer, consulter le rapport.

Écran concerné : `app/audits/[id]/page.tsx`, dans ses cinq états (brouillon, en cours, interrompu, à relire, terminé). Le comportement reste le même (formulaires `POST` vers les Route Handlers, interrogation de l'avancement toutes les 3 s, message d'action refusée) ; seule la présentation change, sauf choix contraire au §4.

## 2. État actuel (captures du 14 décembre 2026, après UI.3)

Fil d'Ariane, titre, puis sections empilées : « Informations » (liste de définitions), « Avancement » (en cours), « Actions », « Fin d'audit », « Avertissements de l'échantillon », tableau « Propositions de l'outil pour l'échantillon », tableau « Pages de l'échantillon » (ou « Pages prévues » avant le lancement).

**Défauts relevés :**
1. **L'état est caché** : « À relire » est une ligne parmi d'autres de la liste « Informations », sans l'étiquette colorée de la liste des audits (UI.1).
2. **Informations trop longues et mêlées** : sept lignes où l'essentiel (auditeur, date) côtoie le technique (moteur, IA, référentiel). À 320 px, la liste occupe tout le premier écran.
3. **Actions mal présentées** : brouillon : « Lancer l'audit », puis « Modifier » et « Supprimer le brouillon » dans une liste **à puces**, empilés sans écart ; les actions sont loin du titre.
4. **Ce qu'il faut faire ensuite n'est pas visible** : sur un audit à relire, les boutons « Relire la page » sont tout en bas, dans la dernière colonne du tableau ; « Consulter le rapport » est proposé alors que rien n'est décidé.
5. **Fin d'audit en texte brut** : le taux (« 86,7 % des critères… ») et le niveau sont des phrases ordinaires ; « Consulter le rapport » et « Reprendre la relecture » empilés sans écart.
6. **Tableau des propositions peu lisible** : cinq lignes sur toute la largeur, chiffres loin des libellés, statuts à zéro affichés.
7. **Tableau des pages illisible à 320 px** : six colonnes, mots coupés lettre par lettre (« p a g e - 1 »), étiquettes de statut empilées dans une liste à puces. À 1280 px déjà, « page-1 » passe sur deux lignes et le titre répète l'adresse quand la page n'a pas de libellé.
8. **Pages prévues** (brouillon) : même tableau, le titre répète l'adresse.
9. **Avertissements** : simple liste sous un titre, sans encadré.

## 3. Suggestions

### 3.1 En-tête (recommandé)

`PageHeader` (UI.1) : titre, étiquette d'état pleine (`AuditStatusTag`, comme dans la liste), ligne secondaire « 14 décembre 2026 à 18:00 · Camille · RGAA 4.1.2 », et les **actions de l'état** à droite (sous le titre à 320 px) :
- brouillon : « Lancer l'audit » (principal), « Modifier », « Supprimer le brouillon » (secondaires) ;
- interrompu : « Relancer l'audit » (principal), « Modifier » ;
- en cours : « Arrêter l'audit » (destructeur) ;
- à relire : « Terminer l'audit » (principal) quand plus rien n'est à décider, « Consulter le rapport » (secondaire) dès qu'un critère est décidé ;
- terminé : « Consulter le rapport » (principal), « Reprendre la relecture » (secondaire).

Le message d'action refusée reste un encadré `error` juste sous l'en-tête.

### 3.2 Synthèse en cartes (recommandé)

Une rangée de cartes (`Card`), une colonne à 320 px :
- **Avancement** : « 2 / 212 critères décidés » et la barre de progression (`ProgressBar`, UI.1), « Il reste 210 critères à décider. » ;
- **Résultat** (audit terminé et complet seulement) : taux en gros (« 86,7 % »), niveau en étiquette (« Conformité partielle »), « Terminé le 14 décembre 2026 à 18:00 » ;
- **Propositions de l'outil** : étiquettes de statut avec leur nombre, en ligne (« Non conforme 2 · À vérifier 3 · Non évalué 101… »), statuts à zéro omis.

La section « Fin d'audit » disparaît : son contenu passe dans l'en-tête (actions) et les cartes Avancement et Résultat.

### 3.3 Pages de l'échantillon en cartes (recommandé)

Une liste de cartes, une par page, dans l'ordre du plan :
- titre de la carte : « Page 1 · Accueil » (libellé, ou « Page 1 » seul s'il n'y en a pas) et le type en étiquette ;
- adresse en ligne secondaire (coupée proprement si longue) ;
- propositions de la page en étiquettes, en ligne, sans puces ;
- « 0 / 106 critères décidés » avec sa barre, et « Relire la page » (principal tant qu'il reste des critères, secondaire ensuite) ;
- page non auditable : carte en ton `warning`, « Non auditable : Réponse HTTP 404. », pas de bouton.

*Alternative* : garder le tableau, réduit à quatre colonnes (Page, Propositions, Avancement, action) et empilé sous 40rem (`stackOnNarrow`, UI.1). Plus dense à 1280 px, mais les étiquettes et le bouton y restent à l'étroit ; le tableau n'apporte pas de comparaison ligne à ligne qui justifie la grille.

### 3.4 Pages prévues (brouillon, interrompu)

« Page 1 · Accueil » puis l'adresse et le type en ligne secondaire ; plus de titre qui répète l'adresse. Rendu en cartes, comme les pages de l'échantillon (§7).

### 3.5 Détails techniques repliés

Moteur, IA (fournisseur et dépense), dernier lancement, dans un `details` « Détails techniques » en bas de l'écran, replié par défaut.
- *Alternative écartée* : les garder visibles dans une carte. Utiles pour la traçabilité, pas pour la décision ; ils encombrent le premier écran.

### 3.6 Avertissements en encadré

Encadré `warning` « Avertissements de l'échantillon (n) » avec la liste, sous les cartes de synthèse.

### 3.7 Audit en cours et interrompu

- En cours : la carte Avancement contient la zone mise à jour toutes les 3 s (`ProgressRegion`, inchangée, région `status`) et « Actualiser l'avancement » (secondaire, utile sans JavaScript).
- Interrompu : encadré `warning` « Audit interrompu : `<motif>`. Il sera relancé depuis le début. » sous l'en-tête.

## 4. Choix retenus

1. En-tête avec état et actions de l'état (§3.1).
2. Cartes de synthèse ; section « Fin d'audit » supprimée (§3.2).
3. Pages de l'échantillon en cartes (§3.3).
4. Propositions de l'outil en étiquettes, statuts à zéro omis.
5. Détails techniques repliés (§3.5).
6. Avertissements en encadré (§3.6) ; encadré d'interruption (§3.7).

## 5. Conception

### 5.1 Service (`getAuditOverview`)

- `metaLine` : « 10 décembre 2026 à 13:00 · Camille · RGAA 4.1.2 » (auditeur omis s'il n'est pas connu).
- `interruption` : audit interrompu seulement, « Audit interrompu : `<motif>`. Il sera relancé depuis le début. » (espace insécable avant « : », point ajouté au motif qui n'en a pas ; sans motif : « Audit interrompu. Il sera relancé… ») ; `null` sinon.
- Pages prévues et pages de l'échantillon : `heading` « Page 1 · Accueil », « Page 3 » quand le titre est l'adresse (ni libellé ni titre du document).
- Page auditée : `progress` (`decided`, `total`, libellé « 2 critères décidés sur 106 ») remplace `decidedLabel`.
- `finish.showReport` : audit terminé, ou au moins un critère décidé.

### 5.2 Écran

- **En-tête** (`PageHeader`) : titre ; actions de l'état sur la ligne du titre (§3.1) ; dessous, étiquette d'état pleine (`AuditStatusTag`, enveloppe `data-testid="audit-status"`) et ligne `metaLine`. « Relire la page » reste dans chaque carte de page.
- Encadré `error` d'action refusée, puis encadré `warning` d'interruption.
- **Audit en cours** : carte « Avancement » (zone mise à jour, « Actualiser l'avancement »).
- **Audit à relire ou terminé** : rangée de cartes (`CardGrid`) :
  - « Avancement » : libellé, barre, critères restants ;
  - « Résultat » (audit terminé) : taux en grand (`KeyFigure`), niveau en étiquette `info`, phrase du taux, date de fin ; sans taux (audit terminé incomplet) : date de fin seule ;
  - « Propositions de l'outil » (`StatusCounts`).
- Encadré `warning` « Avertissements de l'échantillon (n) ».
- **Pages** : liste de cartes (`CardGrid as="ul" layout="stack"`, `Card as="li"`), titre de niveau 3, adresse et type en ligne secondaire ; page auditée : propositions, avancement et barre, « Relire la page » (principal tant qu'il reste des critères à décider, secondaire ensuite) ; page non auditable : carte `warning`, « Non auditable : … ».
- **Détails techniques** : `details` replié (moteur et IA pour un audit à résultats, dernier lancement s'il y en a un) ; absent pour un brouillon jamais lancé.

### 5.3 Composants `ui/`

- `Card` : `as` (`div`, `li`, `section`), `labelledBy` (région nommée), `tone="warning"` (fond d'avertissement, bord gauche épais).
- `CardGrid` : `as` (`div`, `ul`), `layout` `row` (colonnes de 16rem au moins, une seule à 320 px) ou `stack`.
- `StatusCounts` : liste d'étiquettes de statut suivies de leur nombre, zéros omis, rien si tout est à zéro.
- `KeyFigure` : chiffre clé en grand.
- `SecondaryLine` : coupe les adresses longues (`overflow-wrap: anywhere`).

## 6. Tests

- Unitaires : `metaLine`, `heading` (pages prévues et auditées), `interruption`, `showReport`, `progress` par page ; composants `Card`, `CardGrid`, `StatusCounts`, `KeyFigure` ; paires de contraste du fond d'avertissement.
- Intégration : en-tête (étiquette, ligne, actions sur la ligne du titre, variantes), cartes de synthèse, propositions, cartes de pages, détails repliés, encadré d'interruption, fin d'audit sur les cartes ; 320 px sans débordement (vue à relire et terminée).
- Écran repassé au moteur de l'outil (tests existants).

## 7. Ajustements de la phase de code

1. Pages prévues en cartes (comme les pages de l'échantillon) plutôt qu'en liste numérotée : même présentation avant et après le lancement, pas de numéro répété (« 1. Page 1 »).
2. Carte « Résultat » affichée pour tout audit terminé (date de fin) ; taux, niveau et phrase seulement s'il est complet. Un audit terminé puis modifié par la CLI n'a donc pas de taux mais garde sa date.
3. Niveau en étiquette de ton `info` (le même pour les trois niveaux) : la couleur ne juge pas le résultat.
4. `data-testid="audit-status"` est sur une enveloppe de l'étiquette (l'étiquette ne reçoit pas d'attribut de test).
5. `CardGrid` lève la longueur de ligne des listes (`base.css`, 70ch) : les cartes de pages prennent toute la largeur.
6. Tests existants modifiés en plus de ceux prévus (signalés) : `finish.test.ts` (champ `showReport` dans les deux comparaisons complètes), `ui/structure.test.ts` (24 composants au lieu de 21), `tokens.test.ts` (paires de contraste sur le fond d'avertissement, ajout). Dans `finish.int.test.ts`, le lien vers le rapport de l'audit `REVIEW_ID` dépend des décisions déjà prises par les autres fichiers de tests : le test vérifie la cohérence (lien présent si et seulement si un critère est décidé), l'adresse est vérifiée sur l'audit terminé.
