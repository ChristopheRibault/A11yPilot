# Étape UI.7 : constats hors grille

> Statut : **étape terminée** (15 décembre 2026) : les deux recommandations du §4 retenues. Ajustements de la phase de code au §7.

## 1. Rôle

L'écran « Constats hors grille » (`/audits/<id>/pages/<page-n>/hors-grille`) montre les constats que l'outil n'a pu rattacher à aucun critère du RGAA. L'auditeur y passe une fois par page, pour vérifier que rien d'utile ne lui échappe, puis revient à la grille. L'écran est en lecture seule : rien à décider, rien à reprendre.

Écran concerné : `hors-grille/page.tsx`, et `FindingList` (détail des constats), **partagé avec l'écran d'un critère** (UI.6). Restent inchangés : l'adresse, les constats affichés et leur ordre, les réponses 404.

## 2. État actuel (captures du 15 décembre 2026)

Titre, « Page : Accueil (adresse) », phrase d'explication, puis une section par règle : « Règle non rattachée (axe/regle-inconnue) » et la liste numérotée des constats.

**Défauts relevés :**

1. **En-tête différent des autres écrans** : pas de « Page 1 · Accueil », pas de nombre de constats.
2. **Aucun retour en bas de page** : seul le fil d'Ariane ramène à la grille.
3. **Identifiant technique dans le titre de section**, entre parenthèses avec le nombre de constats.
4. **Répétitions** : le message de la règle est répété dans chaque constat, comme le niveau. Même défaut dans « Détail des n constats » de l'écran d'un critère.
5. **Listes imbriquées** (numéros, puis puces, puis extrait HTML collé dessous) : difficile de voir où finit un constat.
6. **Écran vide** : une phrase seule, sans retour.

## 3. Suggestions

### 3.1 En-tête (recommandé)

`PageHeader` : titre « Constats hors grille » (inchangé), dessous « Page 1 · Accueil » et l'adresse, puis « 3 constats, 2 règles ». Bouton « Retour à la grille » sur la ligne du titre, et de nouveau en bas de page. La phrase d'explication reste, mot pour mot, en encadré `info`.

### 3.2 Une carte par règle (recommandé)

Même carte que sur l'écran d'un critère (UI.6, §3.3) : étiquette du niveau, message en titre de section avec le nombre de constats, « Règle axe/regle-inconnue » en ligne secondaire, recommandation, détail des constats. Sans bouton de reprise.

- **Détail déplié** jusqu'à 3 constats, replié au-delà : c'est le contenu principal de cet écran, mais une règle peut en avoir beaucoup.
- *Alternative* : toujours replié, comme sur l'écran d'un critère. Plus compact, mais un clic de plus pour chaque règle.

### 3.3 Détail d'un constat (recommandé, vaut aussi pour l'écran d'un critère)

- Constats séparés par un trait, numérotés.
- **Le niveau, le message et la recommandation ne sont affichés que s'ils diffèrent** de ceux de la règle, déjà visibles au-dessus. Le test RGAA (« Test 1.1.1 ») est toujours affiché.
- Preuves : nom en texte secondaire (« Élément », « Fichier », « Mesure »), valeur à côté ; extrait HTML dans un bloc sur fond gris, qui passe à la ligne.
- *Alternative* : garder toutes les informations sur chaque constat. Autonome, mais répétitif dès deux constats.

### 3.4 Écran vide

`EmptyState` neutre : « Aucun constat hors grille pour cette page. » et le bouton « Retour à la grille ».

## 4. Choix retenus

1. **Détail déplié** jusqu'à 3 constats, replié au-delà (§3.2).
2. **Informations répétées retirées** du détail, y compris sur l'écran d'un critère (§3.3).

## 5. Conception

- **Service** : `getUnmappedScreen` reçoit `page.heading` et `summary` (« 3 constats, 2 règles ») ; chaque groupe de constats reçoit son niveau (`certain` si l'un des constats l'est, sinon celui du premier, comme `findingGroups`) et sa recommandation. Ce qui est propre à un constat est décidé dans la couche de services, pas dans l'écran.
- **Écran** : carte d'une règle commune à `Proposal` et à cet écran (niveau, message, règle, recommandation) ; le titre est un titre de section ici, un texte en gras sur l'écran d'un critère.
- **Composants `ui/`** : liste des constats (séparateurs, numéros) et ligne de preuve (nom, valeur) ; réutilisés : `PageHeader`, `Card`, `CardGrid`, `Tag`, `Notice`, `EmptyState`, `SecondaryLine`, `ButtonLink`.

### Hors périmètre

Rattacher un constat à un critère depuis cet écran : utile, mais c'est un comportement nouveau, à étudier après la démo.

## 6. Tests

- **Unitaires** : résumé accordé (« 1 constat, 1 règle »), titre de la page, niveau et recommandation d'un groupe, informations d'un constat omises quand elles sont identiques et gardées quand elles diffèrent.
- **Intégration** : en-tête, retour à la grille en haut et en bas, détail déplié, écran vide avec retour, aucun bouton de reprise, rien ne déborde à 320, 768 et 1280 px ; l'extrait HTML du site audité reste affiché en texte, jamais interprété.
- **Écran repassé au moteur de l'outil** : aucun constat `certain`.
- **Tests existants à adapter** (seront signalés) : « constat complet » de l'écran d'un critère, qui attend « Constat certain » et la recommandation dans le détail ; groupes de `getUnmappedScreen` ; nombre de composants.

## 7. Ajustements de la phase de code

1. **Documentation de la règle** : même principe que le message et la recommandation ; le lien passe sur la carte de la règle, et n'apparaît sur un constat que si son adresse diffère.
2. **Service** : `findingDetailGroups` porte `level`, `recommendation` et `help`, et met à `null` ce qu'un constat répète (`GroupedFindingView`) ; `getCriterionScreen` s'en sert aussi. `unfoldedByDefault` (3 constats au plus), `unmappedSummary`, `pageIndex` (rang de la page dans le plan, commun avec l'écran d'un critère).
3. **Composants** : `SeparatedList` et `LabelledValue` dans `ui/` ; `RuleSummary` (tête de la carte d'une règle), commun à `Proposal` et à cet écran ; `FindingList` fusionné dans `FindingDetails` (option `open`). Les blocs `pre` ont un fond gris (`base.css`).
4. **Écran vide** : un seul « Retour à la grille », dans l'encadré.
5. **Tests existants modifiés** (signalés) : `evidence.test.ts` (message non répété, champs ajoutés aux groupes et à la page) ; `review.test.ts` (détail des groupes du critère) ; `structure.test.ts` (33 composants au lieu de 31) ; `evidence.int.test.ts` (niveau, recommandation et documentation cherchés sur la carte de la règle, plus dans le détail).
