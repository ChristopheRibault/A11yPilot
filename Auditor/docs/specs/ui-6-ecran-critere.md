# Étape UI.6 : écran d'un critère

> Statut : **étape terminée** (15 décembre 2026) : les six recommandations du §4 retenues. Ajustements de la phase de code au §7.

## 1. Rôle

L'écran d'un critère (`/audits/<id>/pages/<page-n>/criteres/<n.m>`) est celui où l'auditeur décide. Il y passe jusqu'à 106 fois par page : il doit pouvoir **lire les constats de l'outil, choisir un statut, rédiger les non-conformités et passer au critère suivant** avec le moins de défilement possible.

Écran concerné : `criteres/[criterion]/page.tsx` et ses composants `ReviewForm`, `FindingDetails`, `CriterionImages`. Restent inchangés : les adresses, l'enregistrement (révision, conflit, journal), les reprises (« Reprendre la proposition », « Reprendre comme non-conformité ») et l'usage complet sans JavaScript.

## 2. État actuel (captures du 15 décembre 2026)

De haut en bas : titre « Critère 1.1 », section « Thématique Images : critère 1.1 », proposition de l'outil et constats, saisie, images de l'auditeur, journal, navigation. Hauteur : environ 2 850 px à 1280 px de large, 3 400 px à 320 px, pour un critère qui n'a que deux constats.

**Défauts relevés :**

1. **Constats et saisie éloignés** : la description d'une non-conformité se rédige un écran plus bas que les constats qu'elle décrit, alors que la moitié droite de l'écran est vide.
2. **En-tête redondant** : « Critère 1.1 », puis « Thématique Images : critère 1.1 » ; l'intitulé, qui est l'information utile, est en texte ordinaire. Le statut déjà décidé n'apparaît pas en haut.
3. **Une non-conformité vide toujours affichée** (environ 600 px), même pour un critère conforme ou non applicable, les cas les plus fréquents.
4. **Cadres imbriqués** sur trois niveaux (non-conformités, non-conformité 1, impact), collés les uns aux autres.
5. **Constats peu lisibles** : listes à puces imbriquées ; le niveau (« Certain », « À vérifier ») est du texte gras, l'identifiant technique de la règle passe avant le message.
6. **Ajouter une non-conformité recharge la page** ; pour en retirer une, il faut cocher une case puis enregistrer. Même gêne que celle corrigée en UI.2 pour les pages de l'échantillon.
7. **Navigation entre critères seulement tout en bas**, en liste à puces, un bouton par ligne.
8. **Deux boutons principaux** : « Enregistrer » et « Ajouter l'image ».
9. **Messages discrets** : « Saisie enregistrée. » et la lecture seule sont des phrases ordinaires.
10. **Lecture seule incomplète** : pour un audit terminé, la recommandation, l'impact et « facile à corriger » des non-conformités ne sont pas affichés.
11. **Journal** : tableau à cinq colonnes, serré à 320 px.

## 3. Suggestions

### 3.1 En-tête (recommandé)

- Titre « Critère 1.1 » (inchangé) et, sur la même ligne, le **statut final enregistré** (`FinalStatusTag`).
- Intitulé du critère juste dessous, en texte plus grand ; puis une ligne secondaire « 1. Images · Page 1 · Accueil · `https://exemple.fr/` ».
- « Tests du critère » replié, comme aujourd'hui. La section « Thématique Images : critère 1.1 » disparaît.
- **Navigation** « Critère précédent », « Retour à la grille », « Critère suivant » sur une ligne, sous l'en-tête **et** en bas de page.

### 3.2 Deux colonnes au large (recommandé)

Au-delà de 64rem : **proposition et constats à gauche, saisie à droite**. En dessous, l'un après l'autre, dans le même ordre qu'aujourd'hui. Images et journal restent en pleine largeur dessous.

- L'ordre du code ne change pas : proposition, puis saisie (clavier et lecteurs d'écran).
- *Alternative* : une seule colonne, plus compacte. Plus simple, mais garde le va-et-vient entre constats et rédaction.

### 3.3 Proposition et constats

- Carte « Proposition de l'outil » : étiquette du statut proposé, bouton « Reprendre la proposition » et son explication en ligne secondaire ; détecteurs en ligne secondaire (« Vérifié par axe »), échecs en encadré `warning`.
- **Une carte par règle** : étiquette du niveau (« Certain » en `danger`, « À vérifier » en `warning`, « Proposition de l'IA » en `info`), message en gras avec le nombre de constats, recommandation, éléments concernés, détail replié, bouton « Reprendre comme non-conformité ». L'identifiant de la règle (`axe/image-alt`) passe en ligne secondaire.

### 3.4 Saisie

- **Ordre** : statut, non-conformités, commentaire, motif du changement. Le motif, rarement rempli, passe en dernier, avec une aide (« Noté dans le journal, si le statut change »).
- **Statut sur une ligne** (au large), zones de clic de 44 px ; impact d'une non-conformité sur une ligne aussi.
- **Non-conformités affichées seulement si utiles** : quand « Non conforme » est coché, quand il en existe déjà, ou en cas d'erreur sur l'une d'elles. Réalisé en CSS (`:has()`), donc immédiat et sans JavaScript.
  - Une saisie masquée n'est jamais perdue : repasser à « Conforme » ne vide rien, et les non-conformités déjà enregistrées restent visibles avec la mention « ne comptent pas ».
  - *Alternative* : toujours affichées, comme aujourd'hui.
- **Une carte par non-conformité**, sans cadre autour de l'ensemble.

### 3.5 Ajouter et retirer une non-conformité sans rechargement (recommandé)

Comme les pages de l'échantillon (UI.2, §8 et §9) :

- « Ajouter une non-conformité » ajoute la carte sur place et place le focus dans sa description ;
- un bouton à icône « Retirer la non-conformité 2 » remplace la case « Supprimer cette non-conformité » ; annonce dans une zone de statut ;
- rien n'est enregistré avant « Enregistrer » ;
- sans JavaScript, les deux boutons envoient le formulaire, qui revient avec les saisies gardées.

### 3.6 Enregistrer

« Enregistrer » (principal) et « Enregistrer et passer au critère suivant » (secondaire), dans `FormActions`. La touche Entrée enregistre, comme aujourd'hui : le bouton principal correspond ainsi à l'action d'Entrée.

- *Alternative* : mettre « Enregistrer et passer au critère suivant » en principal, car c'est le geste le plus fréquent pendant une relecture. Entrée devrait alors faire de même, avec le risque de quitter un critère sans le vouloir.

### 3.7 Images de l'auditeur

- Images en vignettes dans des cartes (légende, date, « Supprimer »).
- Formulaire d'ajout **replié** sous « Ajouter une image », ouvert après une erreur ; bouton « Ajouter l'image » secondaire, pour n'avoir qu'un bouton principal à l'écran.

### 3.8 Journal

Section « Journal du critère » : tableau à légende masquée, lignes empilées sous 40rem ; une phrase quand il est vide (inchangé).

### 3.9 Messages et lecture seule

- « Saisie enregistrée. » en encadré `success`, toujours annoncé (`role="status"`) ; après un passage au critère suivant, le critère précédent est un lien.
- Audit terminé : encadré `info` « Audit terminé : la saisie est en lecture seule. » et carte « Décision de l'auditeur » avec les **non-conformités complètes** (description, recommandation, impact, facile à corriger).
- Conflit entre deux onglets : même carte, sous le titre « Version enregistrée » (inchangé), en ton `warning`.

## 4. Choix retenus

1. **Deux colonnes** au-delà de 64rem (§3.2).
2. **Non-conformités masquées** tant que « Non conforme » n'est pas coché (§3.4).
3. **Ajouter et retirer sans rechargement**, la case « Supprimer » disparaît (§3.5).
4. **Bouton principal** : « Enregistrer » (§3.6).
5. **Ordre de la saisie** : statut, non-conformités, commentaire, motif (§3.4).
6. **Ajout d'image replié** (§3.7).

## 5. Conception

### 5.1 Service (`review.ts`)

- `CriterionScreen` : `page.heading` (`pageHeading`), `criterion.themeNumber`, statut final enregistré, `levelLabel` et ton de chaque groupe de constats, non-conformités de la saisie enregistrée avec le libellé de leur impact.
- `readReviewIntent` : nouvelle intention « retirer la non-conformité n » (hors limites : ignorée) ; l'ancienne case `nc-<n>-supprimer` n'est plus lue.

### 5.2 Écran et composants

- Composants réutilisés : `PageHeader`, `Card`, `Tag`, `FinalStatusTag`, `Notice`, `FormSection`, `FieldGroup`, `FormActions`, `IconButton`, `DataTable` (`hiddenCaption`, `stackOnNarrow`), `SecondaryLine`.
- Nouveaux composants `ui/` : disposition en deux colonnes, groupe de boutons radio sur une ligne, rangée de navigation (commune avec les pages voisines de la grille si elle s'y prête).
- Nouveau composant client `NonConformityRows`, sur le modèle de `PageRows` (clés stables, focus, annonces).

### 5.3 Hors périmètre

- « Passer au prochain critère non testé » : utile, mais c'est un comportement nouveau ; à décider après la démo.
- Agrandissement des images dans la page, modification d'une légende.

## 6. Tests

- **Unitaires** : champs ajoutés à `getCriterionScreen` ; intention « retirer » (rang valide, hors limites, saisies gardées) ; nouveaux composants.
- **Intégration** : en-tête et navigation en haut et en bas ; constats et saisie côte à côte à 1280 px, l'un sous l'autre à 320 px, rien ne déborde à 320, 641, 768, 1024, 1025 et 1280 px ; non-conformités masquées puis affichées au choix du statut, avec et sans JavaScript ; erreur sur une non-conformité toujours visible ; ajouter et retirer avec et sans JavaScript (focus, annonce, rien d'enregistré) ; lecture seule complète ; un seul bouton principal.
- **Écran repassé au moteur de l'outil** : aucun constat `certain`, pour un critère vide, non conforme et en lecture seule.
- **Tests existants à adapter** (seront signalés) : « non-conformités : ajouter, enregistrer, supprimer » (bouton au lieu de la case) ; « statut autre que NC avec des non-conformités » (la description se remplit avant de changer de statut) ; légende et lignes du journal ; nombre de composants.

## 7. Ajustements de la phase de code

1. **Service** : `CriterionScreen.stored` (statut final, commentaire, non-conformités avec le libellé de leur impact) sert à l'en-tête, à la lecture seule et au conflit. Les libellés et tons des niveaux de constat restent dans l'écran (`Proposal`) ; `IMPACT_LABELS` passe de `report.ts` à `review-form.ts`.
2. **Case « Supprimer » retirée partout** : le champ `remove` de `NonConformityFields` disparaît ; `removeNonConformity` (pure) et l'intention `retirer-non-conformite:<n>` la remplacent.
3. **Retirer la seule non-conformité** laisse une carte vierge : il y a toujours où écrire.
4. **Erreurs de saisie** listées dans le nouvel ordre du formulaire : statut, non-conformités, commentaire, motif.
5. **Composants `ui/`** : `SplitLayout` (deux blocs, côte à côte au-delà de 64rem), `ChoiceGroup` (choix sur une ligne), `ConditionalFields` (affichés quand un choix `data-reveals` est coché, ou `open`) ; `PageHeader` reçoit `lead`. La navigation réutilise `InlineFields`.
6. **Composants d'écran** : `Proposal` sorti de `ReviewForm`, `StoredDecision`, `NonConformityRows` (client) ; `rowErrors` commun avec `PageRows`.
7. **Navigation** : « Retour à la grille » (au lieu de « Retour à la grille de la page ») ; les deux zones ont un nom distinct (« Critères de la page », « Critères de la page (bas de page) »).
8. **Adresse** : le numéro du critère précédent, lu dans l'adresse, n'est repris dans un lien que s'il a la forme `n.m`.
9. **Tests existants modifiés** (signalés) : `review-form.test.ts` et `review.test.ts` (plus de `remove`, ordre des erreurs, champs ajoutés) ; `structure.test.ts` (31 composants au lieu de 28) ; `review.int.test.ts` (bouton « Retirer », non-conformité saisie avant de changer de statut, deux navigations) ; `evidence.int.test.ts` (formulaire d'image à déplier) ; `ui.int.test.ts` (« Ajouter l'image » secondaire, « Retour à la grille »).
