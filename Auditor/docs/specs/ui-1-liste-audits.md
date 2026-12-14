# Étape UI.1 : liste des audits

> Statut : **étape terminée** (14 décembre 2026). Toutes les suggestions du §3.1 au §3.3 sont retenues ; les suggestions facultatives (§3.4) restent hors étape. Ajustements de la phase de code au §7.

## 1. Rôle

Rendre la page d'accueil (`/`) claire et agréable pour la démonstration : voir d'un coup d'œil où en est chaque audit, et créer un audit. Elle s'appuie sur le socle de UI.0 (boutons, étiquettes, tableaux, cartes).

Écran concerné : `app/page.tsx` (liste, état vide) et `app/_components/DataStateNotice.tsx` (base absente, non configurée, illisible).

## 2. État actuel (captures du 14 décembre 2026, après UI.0)

- Titre « Audits », bouton « Nouvel audit » dessous, tableau « Audits enregistrés » à six colonnes : Audit, Date, Pages, Avancement, État, Taux.
- **Défauts relevés :**
  1. **À 320 px, six colonnes ne tiennent pas** : les mots sont coupés au milieu (« Avanc-ement », « Ét-at », « Ta-ux », « décem-bre »). C'est le défaut le plus visible.
  2. L'état (« À relire », « Terminé ») est du texte simple : rien ne distingue un brouillon d'un audit terminé au premier regard.
  3. L'avancement est une phrase (« 2 critères décidés sur 212 ») : on ne voit pas la proportion.
  4. La date et le nombre de pages occupent deux colonnes pour une information secondaire.
  5. Le bouton « Nouvel audit » est isolé sous le titre ; il prend une ligne à lui seul.
  6. État vide et états de la base (« Aucun audit enregistré », « Dossier de données non configuré », « Base d'audits illisible ») : cadre gris, lien « Nouvel audit » pris dans une phrase.

## 3. Suggestions

### 3.1 Tableau resserré (recommandé)

Garder un vrai tableau, mais à **quatre colonnes** :

| Colonne | Contenu |
|---|---|
| Audit | nom (lien), puis en petit texte secondaire : date, auditeur s'il est connu, pages (« 3 pages, 1 non auditable ») |
| État | étiquette pleine : Brouillon (neutre), En cours (information), Interrompu (avertissement), À relire (en attente), Terminé (succès) |
| Avancement | barre de progression fine (décorative) et texte court « 2 / 212 critères » ; « — » sans résultats |
| Taux | « 86,7 % » en gras, avec le niveau dessous en petit (« Conformité partielle ») ; « — » sinon |

- Tient à 320 px sans couper les mots : **faux**, voir le §7 (lignes empilées sur écran étroit).
- Garde la comparaison ligne à ligne et les en-têtes de tableau pour les lecteurs d'écran.
- *Alternative écartée* : une carte par audit (liste d'articles). Plus « moderne », mais on perd la lecture en colonnes, et les tests qui lisent le tableau seraient tous à réécrire.

### 3.2 En-tête de la page

- Titre « Audits » à gauche, bouton « Nouvel audit » à droite sur la même ligne (passe dessous à 320 px).
- Sous le titre, une phrase de résumé en texte secondaire : « 5 audits : 2 à relire, 1 terminé, 2 brouillons. »

### 3.3 État vide et états de la base

- Carte centrée, titre, explication courte, bouton principal « Créer un audit » (au lieu du lien dans la phrase), commande de la CLI dans un bloc de code.
- Base non configurée et base illisible : encadré `warning` et `error` (UI.0), même structure.

### 3.4 Suggestions facultatives

- **Tri** par date (plus récent d'abord, comme aujourd'hui) : rien à changer ; un tri au choix est hors démo.
- **Filtre par état** (formulaire GET, sans JavaScript) : utile au-delà d'une dizaine d'audits ; à garder pour plus tard.
- **Ligne entière cliquable** : écartée (un seul lien par ligne, sur le nom, reste plus clair au clavier et au lecteur d'écran).

## 4. Choix retenus

1. Tableau resserré à quatre colonnes : Audit, État, Avancement, Taux (§3.1).
2. État en étiquette pleine (`Tag`), avec les tons proposés.
3. Barre de progression décorative (`aria-hidden`) et texte court « 2 / 212 critères ».
4. Niveau de conformité sous le taux, en texte secondaire.
5. Auditeur affiché sous le nom de l'audit, s'il est connu.
6. Phrase de résumé sous le titre.
7. Nouvel état vide avec bouton principal « Créer un audit ».
8. Tri, filtre par état et ligne entière cliquable : hors étape (§3.4).

## 5. Conception

### 5.1 Service `listAudits`

`AuditListItem` devient :

| Champ | Contenu |
|---|---|
| `id`, `title`, `href`, `dateLabel` | inchangés |
| `status` | état de l'audit (`draft`, `running`, `interrupted`, `review`, `done`), pour le ton de l'étiquette |
| `statusLabel` | « Brouillon », « En cours »… (inchangé) |
| `auditor` | nom de l'auditeur, `null` s'il n'est pas connu |
| `pagesLabel` | **libellé court** : « 3 pages, 1 non auditable », « 4 pages, 2 non auditables », « 2 pages », « 1 page » ; sans résultats : « 2 pages prévues » (inchangé) |
| `progress` | `{ decided, total, label }` ; `label` **court** : « 0 / 212 critères », « 1 / 106 critères » ; sans résultats : `{ 0, 0, '—' }` (inchangé) |
| `rateLabel` | inchangé (« 86,7 % », « Sans objet », « — ») |
| `levelLabel` | niveau d'un audit terminé et complet (« Conformité partielle »…), `null` sinon (et pour « Sans objet ») |

La vue d'ensemble garde sa phrase « 2 critères décidés sur 212 ».

`auditListSummary(items)` (pure) : « 5 audits : 2 à relire, 1 terminé, 2 brouillons. ».
- Ordre des états : en cours, interrompu, à relire, terminé, brouillon ; les états absents ne sont pas cités.
- Accords : « 1 audit », « 2 audits » ; « 1 en cours », « 2 en cours » ; « 1 interrompu », « 2 interrompus » ; « 1 à relire », « 2 à relire » ; « 1 terminé », « 2 terminés » ; « 1 brouillon », « 2 brouillons ».
- Espace insécable avant les deux-points. Liste vide : `null` (pas de phrase).

### 5.2 Composants (`ui/`)

- `PageHeader` : titre de niveau 1 et actions sur une même ligne (les actions passent dessous quand la place manque), puis un contenu facultatif sous le titre (phrase de résumé).
- `ProgressBar` (`value`, `max`) : barre fine, **décorative** (`aria-hidden="true"`) ; le texte voisin porte l'information. Largeur bornée entre 0 et 100 % ; `max` nul → barre vide.
- `SecondaryLine` : ligne de texte secondaire (petite taille, couleur atténuée), sous un nom ou une valeur.
- `EmptyState` reçoit `tone` (`neutral` par défaut, `warning`, `error` : fond et bordure du ton) et `action` (bouton affiché sous l'explication).

### 5.3 Écran `/`

- `PageHeader` : « Audits », bouton principal « Nouvel audit » (liste non vide seulement), phrase de résumé.
- Tableau « Audits enregistrés » :
  - Audit : lien vers la vue d'ensemble, puis `SecondaryLine` « date · auditeur · pages » (auditeur omis s'il est inconnu) ;
  - État : `AuditStatusTag` (composant de l'application, `app/_components/`) : Brouillon `neutral`, En cours `info`, Interrompu `warning`, À relire `pending`, Terminé `success` ;
  - Avancement : `ProgressBar` (audit avec résultats seulement) et libellé court ;
  - Taux : taux en gras, niveau en `SecondaryLine` dessous.
- Liste vide et base absente : `EmptyState` « Aucun audit enregistré », bouton principal « Créer un audit » (vers `/audits/nouveau`), commande de la CLI dans un bloc de code.
- Dossier non configuré : `EmptyState` ton `warning` ; base illisible : ton `error`. Titres inchangés.

## 6. Tests

Unitaires :
- `audits.test.ts` : forme de l'élément (état, auditeur, libellés courts), accords des pages et de l'avancement, `auditListSummary` (accords, ordre, liste vide).
- `drafts.test.ts` : auditeur d'un brouillon dans la liste.
- `finish.test.ts` : niveau d'un audit terminé, `null` avant la fin et pour « Sans objet ».
- `components.test.tsx` : `PageHeader`, `ProgressBar` (décorative, largeur bornée, `max` nul), `SecondaryLine`, `EmptyState` (ton, action).
- `structure.test.ts` : 16 composants (au lieu de 13).

Intégration :
- `app.int.test.ts` : lignes du tableau à quatre colonnes, phrase de résumé, bouton « Nouvel audit » sur la ligne du titre, bouton « Créer un audit » des états vides.
- `creation.int.test.ts` : ligne du brouillon.
- `finish.int.test.ts` : colonne « Taux » (quatrième), niveau dessous.
- `ui.int.test.ts` : étiquettes d'état (ton), barre décorative, liste à 320 px sans débordement ni mot coupé dans les en-têtes.
- Écran repassé au moteur de l'outil (tests existants).

Tests modifiés (signalés) : lignes du tableau dans `app.int.test.ts`, `creation.int.test.ts`, `finish.int.test.ts` ; élément de liste et libellés dans `audits.test.ts` et `drafts.test.ts` ; nombre de composants dans `structure.test.ts`.

## 7. Ajustements de la phase de code

1. **Lignes empilées à 320 px.** Quatre colonnes ne tiennent pas dans 320 px sans couper les mots : il manque 46 px même en ne coupant aucun mot (« Médiathèque », « Terminé », « Avancement », « Conformité »).
   - `DataTable` reçoit l'option `stackOnNarrow` : sous 40rem, une ligne par bloc, chaque cellule précédée du nom de sa colonne.
   - Ce nom vient de `data-label` et est affiché par la feuille de style avec un texte de remplacement vide (`content: attr(data-label) / ''`) : les technologies d'assistance ne le lisent pas en double.
   - Les en-têtes de colonnes sont masqués visuellement et restent lus.
   - Le tableau garde sa sémantique dans Chromium et Firefox récents. Des rôles explicites (`role="row"`, `"cell"`…) ont été essayés puis retirés : le Nu Html Checker les refuse (8.2), car ARIA in HTML les interdit sur les lignes et cellules d'un tableau. À vérifier avec un lecteur d'écran, Safari compris.
   - Seule la liste utilise l'option. La protection des seuls en-têtes de colonnes, appliquée à tous les tableaux, faisait déborder la grille (76 px) et la vue d'ensemble (44 px) : écartée.
2. **Test de 320 px de la liste** : au lieu des en-têtes sur une ligne, on vérifie qu'**aucun mot** du corps du tableau ne s'étale sur deux lignes (un rectangle par mot) et que les cellules ne sont plus affichées en cellules de tableau.
3. **Constat « à examiner » de l'outil sur la liste** : 10.4 `text-zoom-clipped` sur l'en-tête masqué visuellement (à 640 px, l'affichage empilé s'applique). Ce n'est pas un défaut : c'est une limite du détecteur `text-zoom`, qui compte le texte masqué par la technique du `clip-path`. Piste non traitée : ignorer les éléments de 1 × 1 px rognés.
4. L'écran « Aucun audit enregistré » n'a plus de lien « Nouvel audit » dans la zone principale. Le test qui l'utilisait suit le bouton « Créer un audit » (`creation.int.test.ts`, signalé).

