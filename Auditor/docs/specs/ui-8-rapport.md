# Étape UI.8 : rapport d'audit

> Statut : **terminée** (15 décembre 2026). Les cinq recommandations du §4 ont été validées ; précisions de réalisation au §7.

## 1. Rôle

Le rapport (`/audits/<id>/rapport`) présente le résultat de l'audit, tiré des **seules décisions de l'auditeur**. C'est l'écran que l'on montre : à l'équipe du site, à un commanditaire, en fin de démonstration. Il doit répondre dans l'ordre à : quel est le résultat, sur quelles pages, qu'est-ce qui ne va pas, et quel est le détail par critère.

Écran concerné : `app/audits/[id]/rapport/page.tsx`. Restent inchangés : l'adresse, le calcul du taux et du niveau, la règle « pas de taux tant que l'audit n'est pas terminé et complet », l'absence de toute proposition de l'outil.

## 2. État actuel (captures du 15 décembre 2026)

En-tête en liste de définitions, synthèse en phrases, tableau de l'échantillon, treize tableaux de résultats (106 lignes), puis les non-conformités page par page. Hauteur : environ 11 000 px à 1280 px de large, 21 000 px à 320 px.

**Défauts relevés :**

1. **Le résultat ne ressort pas** : taux, niveau et décomptes sont des phrases et une liste à puces, au même niveau que le reste.
2. **Les non-conformités arrivent en dernier**, après les 106 critères, alors que c'est la partie utile pour corriger.
3. **Aucun sommaire** sur un écran aussi long.
4. **Tableaux aux largeurs variables** d'une thématique à l'autre ; « Non conforme » passe sur deux lignes ; illisibles à 320 px.
5. **Statuts en texte ordinaire** : les critères non conformes ne se repèrent pas dans les 106 lignes.
6. **Pages désignées par leur identifiant** (« page-1 »), ailleurs « Page 1 · Accueil ».
7. **« Aucune non-conformité décrite. » répété** pour chaque critère non conforme sans description : 12 fois sur l'audit d'exemple.
8. **Non-conformités peu hiérarchisées** : description, recommandation et impact dans le même texte ; images de l'auditeur réduites à un lien.
9. **Impression** : l'en-tête de l'application, les boutons et les liens de saisie sortent aussi sur le papier.

## 3. Suggestions

### 3.1 En-tête (recommandé)

`PageHeader` : titre inchangé, étiquette d'état, ligne « Camille · RGAA 4.1.2 · terminé le 14 décembre 2026 à 18:00 », bouton « Retour à l'audit ». La mention « Audit réalisé avec l'aide de A11Y Auditor… » passe en fin de rapport.

### 3.2 Synthèse en cartes (recommandé)

- **Conformité** : taux en grand, niveau en étiquette, phrase officielle, taux moyen des pages.
- **Critères** : conformes, non conformes, non applicables, en étiquettes avec leur nombre.
- **Non-conformités** : nombre total, détail par impact (bloquant, majeur, mineur, non précisé) et nombre de « faciles à corriger ». Décompte nouveau, tiré des seules saisies de l'auditeur.
- Audit non terminé : encadré `info` avec le message actuel (critères restants), sans carte « Conformité ». Échantillon incomplet : encadré `warning`.

### 3.3 Ordre des sections (recommandé)

Synthèse, échantillon, **non-conformités par page**, puis résultats par critère. Sommaire sous la synthèse : les trois sections, et chaque page avec son nombre de critères non conformes.

- *Alternative* : ordre actuel, plus proche de la grille officielle.

### 3.4 Non-conformités par page

- Titre « Page 1 · Accueil », adresse, nombre de critères non conformes.
- **Une carte par critère** : intitulé, puis chaque non-conformité avec sa description, sa recommandation, l'impact en étiquette (bloquant `danger`, majeur `warning`, mineur `neutral`) et « Facile à corriger » ; commentaire ; images en vignettes avec leur légende ; lien vers la saisie.
- **Critères sans description, commentaire ni image** : regroupés en une seule liste en fin de page (« Sans description : 1.2, 1.3, 3.1… », numéros en liens vers la saisie).

### 3.5 Résultats par critère

- Mêmes colonnes fixes dans les treize tableaux : critère, intitulé, statut en étiquette pleine, pages non conformes (« Page 1, Page 3 »). Titre « 1. Images » et décompte « 3 non conformes, 6 conformes » ; légende masquée.
- **Chaque thématique est repliée** (`details`), son décompte visible dans le titre ; dépliées d'office : celles qui ont un critère non conforme.
  - *Alternative* : tout déplié, comme aujourd'hui. Lecture continue, mais très long.
- De 40 à 64rem et en dessous : mêmes dispositions empilées que la grille (UI.5, §8.4).

### 3.6 Impression (recommandé)

Feuille de style d'impression : sans en-tête d'application, fil d'Ariane, sommaire, boutons ni liens de saisie ; thématiques toutes dépliées ; cartes et lignes non coupées entre deux pages. Permet « Imprimer », puis « Enregistrer en PDF » depuis le navigateur, en attendant les exports de la 5.7.

## 4. Points à trancher

1. **Non-conformités avant les 106 critères** (§3.3) : recommandé.
2. **Thématiques repliées**, sauf celles qui ont un critère non conforme (§3.5) : recommandé.
3. **Critères non conformes sans description regroupés** en une liste (§3.4) : recommandé.
4. **Décompte des non-conformités par impact** dans la synthèse (§3.2) : recommandé.
5. **Feuille d'impression** (§3.6) : recommandé.

## 5. Conception

### 5.1 Service (`report.ts`)

- Pages : `heading` (« Page 1 · Accueil ») et `shortLabel` (« Page 1 »), à la place des identifiants, y compris dans l'avertissement d'échantillon incomplet et les liens de saisie.
- Décompte des non-conformités : total, par impact, faciles à corriger. Une non-conformité ne compte que sur un critère non conforme, comme dans le rapport.
- Thématique : `anchor`, décompte par statut et son libellé accordé.
- Page : critères détaillés et critères sans détail, séparés.

### 5.2 Écran et composants

- Réutilisés : `PageHeader`, `Card`, `CardGrid`, `KeyFigure`, `Tag`, `Notice`, `ColumnList`, `DataTable` (`hiddenCaption`, largeurs, `stackOnNarrow="medium"`), `SeparatedList`, `LabelledValue`.
- À ajouter dans `ui/` : étiquette de statut d'un critère de l'échantillon et liste d'étiquettes avec nombre (généralisation de `StatusCounts`) ; règles d'impression.

### 5.3 Hors périmètre

Export de la grille officielle et rapport HTML autonome (5.7), déclaration d'accessibilité (5.6), bouton « Imprimer » (la commande du navigateur suffit).

## 6. Tests

- **Unitaires** : titres des pages, décompte des non-conformités (impact absent compris, critère devenu conforme exclu), décomptes par thématique, séparation des critères avec et sans détail.
- **Intégration** : ordre des sections, synthèse d'un audit terminé et d'un audit à relire (aucun taux), sommaire et ses cibles, thématiques repliées et dépliées, statuts en étiquettes, non-conformité complète avec image, rien ne déborde à 320, 641, 768, 1024, 1025 et 1280 px, rendu d'impression (éléments masqués, thématiques dépliées).
- **Écran repassé au moteur de l'outil** : aucun constat `certain`, audit terminé et audit à relire.
- **Tests existants à adapter** (seront signalés) : ordre des titres de niveau 2, « page-1 » remplacé par « Page 1 », « Aucune non-conformité décrite. », noms des tableaux si la légende change.

## 7. Précisions de réalisation

- **Composants ajoutés** (36 au total) : `TagCounts` (étiquettes et nombres ; `StatusCounts` le compose), `Disclosure` (partie titrée repliable, dépliée à l'impression), `ThumbnailList` (vignettes avec légende). Le statut sur l'échantillon réutilise `FinalStatusTag`.
- **Carte « Critères »** aussi affichée pour un audit à relire, avec les critères non testés.
- **Colonne « Pages »** au lieu de « Pages non conformes » : à 320 px, le nom de colonne recouvrait sa valeur. Dans les lignes empilées, une cellule vide n'affiche plus le nom de sa colonne (`DataTable`, tous les écrans).
- **« Sans description »** : critères non conformes sans description, ni commentaire, ni image.
- **Impression** : règles dans `base.css` (en-tête d'application, `nav`, boutons et `.no-print` masqués), `Card`, `Disclosure` et `Tag` ; elles valent pour tous les écrans. Le contenu replié est affiché par `::details-content`, que les navigateurs anciens ignorent : les thématiques repliées y restent fermées sur le papier.
- **Hauteur** : le rapport reste long (106 intitulés), surtout quand la plupart des thématiques ont un critère non conforme, donc sont dépliées.
