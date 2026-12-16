# Étape UI.0 : socle visuel commun

> Statut : **spec validée** (14 décembre 2026) : toutes les suggestions du §3 retenues (§4) ; tests et code écrits. Le développeur vérifiera le rendu et demandera les retouches.

## 1. Rôle

Donner à toute l'application une apparence **sobre et épurée**, cohérente d'un écran à l'autre, avant de reprendre les pages une par une (UI.1 à UI.9). Le bleu de l'en-tête (`#1b2a4a`) est gardé ; d'autres couleurs ne sont ajoutées qu'au besoin.

Contraintes inchangées (spec 5.1, §6.4) :

- CSS Modules et CSS natif, couches `reset, tokens, base, components` ;
- couleurs par paires vérifiées par contraste (`tokens.test.ts`) ;
- polices du système, aucune ressource distante ;
- tout fonctionne sans JavaScript, à 320 px et avec le texte agrandi à 200 % ;
- chaque écran repassé au moteur de l'outil : aucun constat certain.

## 2. État actuel (relevé dans le code)

Ce qui est déjà stylé :

- jetons (`ui/tokens.css`) : couleurs, espacements, tailles de texte, rayon, anneau de focus orange, largeur de contenu 72rem ;
- base (`ui/base.css`) : corps, `main`, titres de niveau 2, liens, focus, `pre`, images, listes de définitions (`dl`) ;
- composants (`ui/`) : en-tête, pied de page, lien d'évitement, fil d'Ariane, titre de page, tableau de données, encadré (`Notice`), état vide, étiquette de statut proposé, bouton d'envoi par défaut invisible.

Ce qui reste **aux styles du navigateur** (la principale cause de l'aspect brut) :

- **boutons** : 15 dans l'application, tous sans style (« Lancer l'audit », « Enregistrer », « Terminer l'audit »…) ;
- **champs** : `input`, `select`, `textarea`, cases à cocher et boutons radio ; les classes `field` et `field-error` sont posées dans le code mais ne sont définies nulle part ;
- **groupes de champs** : 7 `fieldset` avec leur `legend` ;
- **titres de niveaux 3 et 4** (non-conformités du rapport, images) ;
- **blocs dépliables** `details` et `summary` (constats, tests du critère) ;
- **listes** (`ul`, `ol`) : marges remises à zéro, sans rythme défini ;
- **sections** : simple succession de blocs, sans regroupement visuel.

## 3. Éléments concernés

Chaque élément : ce qu'il est aujourd'hui, puis une suggestion. Les choix sont à faire au §4.

### 3.1 Couleurs et jetons

- Aujourd'hui : fond blanc, texte presque noir, liens bleu vif `#0b4fa8`, bordures gris moyen `#767676`, focus orange, encadré bleu très clair, cinq paires pour les statuts proposés.
- Suggestion :
  - faire du bleu de l'en-tête la **couleur d'accent** (bouton principal, éléments actifs) ;
  - ajouter une petite échelle de **gris neutres** : fond de surface très clair pour les en-têtes de tableau et les cartes, bordure légère pour les séparations, bordure forte (`#767676`, 3:1) pour les champs ;
  - garder l'orange du focus : il se distingue de tout le reste et reste très visible ;
  - ajouter un rouge pour les erreurs et un vert pour les confirmations, seulement s'ils servent aux encadrés (§3.7).

### 3.2 Typographie

- Aujourd'hui : polices du système, titre de page fluide (1,5 à 2rem), niveau 2 à 1,25rem ; niveaux 3 et 4 aux tailles du navigateur.
- Suggestion : une échelle complète et resserrée (h1, h2, h3, h4), graisse 600 plutôt que 700, interlignage 1,5 pour le texte et 1,2 à 1,3 pour les titres, chiffres tabulaires dans les tableaux (taux, décomptes).

### 3.3 Mise en page et rythme

- Aujourd'hui : contenu centré sur 72rem, espacement uniforme de 1,5rem entre les blocs de `main`.
- Suggestion :
  - garder 72rem pour les tableaux, limiter les paragraphes à environ 70 caractères pour la lecture ;
  - rythme vertical à deux niveaux : plus d'espace avant un titre de section qu'entre deux paragraphes ;
  - **cartes** : bloc à bordure légère, coins arrondis, marge intérieure, pour regrouper une section (informations de l'audit, fin d'audit, saisie d'un critère). À utiliser avec retenue.

### 3.4 En-tête

- Aujourd'hui : fond bleu, « AllyTandem » (lien vers l'accueil) et une phrase de rappel « Pré-audit automatique : propositions à valider par un auditeur, pas un audit officiel. » sur la même ligne, qui passe à la ligne sur un écran étroit.
- Suggestion :
  - nom de l'outil à gauche, **navigation** courte à droite : « Audits », « Nouvel audit » ;
  - rappel « pré-audit » gardé en permanence (principe du projet), mais plus discret : bandeau fin sous l'en-tête, ou phrase courte en petit texte.

### 3.5 Pied de page

- Aujourd'hui : une ligne grise « AllyTandem : outil de pré-audit selon le RGAA 4.1.2. ».
- Suggestion : garder la sobriété ; y ajouter la version du moteur et, éventuellement, le rappel « pas un audit officiel » s'il quitte l'en-tête.

### 3.6 Boutons

- Aujourd'hui : boutons du navigateur.
- Suggestion : trois variantes, même hauteur (au moins 44 px de cible), coins arrondis, focus orange :
  - **principal** : fond bleu de l'en-tête, texte blanc (« Lancer l'audit », « Enregistrer », « Terminer l'audit ») ;
  - **secondaire** : fond blanc, bordure et texte bleus (« Filtrer », « Reprendre la proposition », « Ajouter une non-conformité ») ;
  - **destructeur** : rouge, pour « Supprimer le brouillon », « Arrêter l'audit », « Supprimer l'image ».
- Un **lien d'action** peut prendre l'apparence d'un bouton quand il mène à une action principale (« Nouvel audit », « Relire la page », « Consulter le rapport ») ; il reste un lien.
- Un bouton par défaut sans classe reçoit le style secondaire : aucun bouton ne reste brut.

### 3.7 Champs de formulaire

- Aujourd'hui : champs du navigateur ; étiquette, champ et message d'erreur à la suite dans un `p.field` non stylé.
- Suggestion :
  - étiquette au-dessus du champ, en gras léger ; texte d'aide en gris sous l'étiquette ;
  - champ pleine largeur (limitée à environ 40rem), bordure `#767676`, coins arrondis, marge intérieure confortable ;
  - cases à cocher et boutons radio à la couleur d'accent (`accent-color`), cible agrandie ;
  - champ en erreur : bordure rouge épaisse **et** message « Erreur : … » en rouge sous l'étiquette (jamais la couleur seule) ;
  - `fieldset` : bordure légère ou simple titre (`legend`) en gras, sans le cadre gris du navigateur.

### 3.8 Tableaux

- Aujourd'hui : vrais tableaux, légende en gros, traits sous chaque ligne, ligne d'en-tête soulignée de 2 px ; passage à la ligne à 320 px.
- Suggestion : ligne d'en-tête sur fond gris très clair, traits plus légers entre les lignes, légende un peu plus petite (h3), chiffres alignés à droite. Pas de survol de ligne (rien n'y est cliquable en entier).

### 3.9 Encadrés et messages

- Aujourd'hui : un seul encadré, liseré bleu sur fond bleu très clair, utilisé pour l'information comme pour les refus (« Action impossible : … »).
- Suggestion : quatre variantes, toujours avec un mot qui annonce le type (pas la couleur seule) : information (bleu), succès (vert : « Critère enregistré »), avertissement (ambre : rappel pré-audit, échantillon incomplet), erreur (rouge : refus, erreurs de saisie).

### 3.10 Étiquettes

- Aujourd'hui : statuts proposés seulement (cinq couleurs pâles, bordure de la couleur du texte).
- Suggestion :
  - même composant pour les **statuts finaux** (Conforme, Non conforme, Non applicable, Non testé) et pour l'**état d'un audit** (Brouillon, En cours, Interrompu, À relire, Terminé), aujourd'hui en texte simple ;
  - forme plus discrète : pastille arrondie, sans bordure, couleurs pâles gardées ;
  - distinguer d'un coup d'œil « proposition de l'outil » et « décision de l'auditeur » (par exemple : proposition en contour, décision pleine).

### 3.11 Fil d'Ariane et titre de page

- Aujourd'hui : fil d'Ariane en petit texte avec « › », titre de page fluide.
- Suggestion : garder ; resserrer l'espace entre le fil d'Ariane et le titre.

### 3.12 Blocs dépliables

- Aujourd'hui : `details` et `summary` du navigateur.
- Suggestion : résumé en gras avec un chevron, bordure légère autour du bloc ouvert, marge intérieure.

### 3.13 Listes de définitions

- Aujourd'hui : grille à deux colonnes (terme en gras, valeur), une colonne sous 30rem.
- Suggestion : terme en gris secondaire, valeur en texte normal ; présentation en carte pour les « Informations » de l'audit.

### 3.14 Hors périmètre de UI.0

- Mise en page propre à chaque écran (UI.1 à UI.9).
- Mode sombre : écarté pour la démo (le double des paires de couleurs à vérifier).
- Feuille d'impression du rapport : avec UI.8.
- Logo : simple mot-symbole en texte, sauf demande contraire.

## 4. Choix retenus (14 décembre 2026)

Toutes les suggestions du §3 sont retenues :

1. couleur d'accent = bleu de l'en-tête ;
2. rappel « pré-audit » dans un **bandeau fin** sous l'en-tête (même texte qu'aujourd'hui) ;
3. navigation dans l'en-tête : « Audits », « Nouvel audit » ;
4. trois variantes de boutons, liens d'action en forme de bouton ;
5. cartes pour regrouper une section ;
6. encadrés à quatre variantes ;
7. étiquettes génériques (tons), proposition de l'outil en contour, décision de l'auditeur pleine.

## 5. Conception

### 5.1 Jetons de couleur (`ui/tokens.css`)

Les paires de statuts deviennent des **tons** génériques, réutilisés par les étiquettes, les encadrés et les messages (renommage : `--color-status-non-conforme-*` devient `--color-danger-*`, etc.).

| Jeton | Valeur | Vérifié contre | Contraste |
|---|---|---|---|
| `--color-accent` | `#1b2a4a` (bleu de l'en-tête) | texte d'accent | 14,2:1 |
| `--color-accent-hover` | `#2b3f6b` | texte d'accent | 10,4:1 |
| `--color-accent-text` | `#ffffff` | | |
| `--color-surface` | `#f4f6f9` (fond gris très clair) | texte, texte secondaire, lien, bordure, focus | 15,4 / 6,9 / 7,2 / 4,2 / 3,9:1 |
| `--color-border-subtle` | `#d5dae2` (séparations, cartes ; décoratif) | fond | 1,4:1 (au moins 1,3) |
| `--color-danger-strong` | `#b42318` (bouton destructeur, champ en erreur) | texte d'accent, fond | 6,6 / 6,6:1 |
| `--color-danger-strong-hover` | `#8f1c13` | texte d'accent | 9:1 |
| tons `danger`, `warning`, `success`, `neutral`, `pending` | paires des statuts actuelles | texte sur fond pâle ; texte sur fond blanc (étiquette en contour) | 4,5:1 au moins |
| ton `info` | fond `#eef4fb`, texte `#0b4fa8` (ancien encadré) | texte sur fond pâle et sur fond blanc | 7 / 7,8:1 |

Jetons gardés : fond, texte, texte secondaire, lien, bordure (champs, 4,5:1), focus orange, en-tête. Le focus est vérifié contre le fond, l'en-tête, la surface et les fonds pâles des tons.

### 5.2 Base (`ui/base.css`)

- **Titres** : h1 (titre de page, inchangé), h2 1,375rem, h3 1,125rem, h4 1rem ; graisse 600, interlignage 1,25 ; marge au-dessus d'un titre plus grande qu'entre deux paragraphes.
- **Texte** : paragraphes et listes limités à 70 caractères (`max-inline-size: 70ch`), sauf dans les tableaux ; listes avec retrait et espace entre les éléments.
- **Boutons** (`button` sans variante = secondaire) : hauteur au moins 2,75rem (44 px), marge intérieure 0,5rem × 1rem, coins arrondis, graisse 600, police héritée, curseur main. Variantes par `data-variant` (`primary`, `secondary`, `danger`) ; survol : fond plus foncé (principal, destructeur) ou surface (secondaire).
- **Champs** (`input` texte, `select`, `textarea`) : pleine largeur jusqu'à 40rem, hauteur au moins 2,75rem, bordure `--color-border`, coins arrondis, police héritée ; `accent-color` = accent pour cases et boutons radio (1,25rem).
- **`.field`** (étiquette, aide, champ) : colonne, étiquette en graisse 600 ; **`.field-error`** : texte `--color-danger-strong`, graisse 600 ; champ `aria-invalid="true"` : bordure de 2 px `--color-danger-strong`.
- **`fieldset`** : bordure `--color-border-subtle`, coins arrondis, marge intérieure ; `legend` en graisse 600.
- **`details`** : bordure légère, coins arrondis ; `summary` en graisse 600 avec un chevron qui tourne à l'ouverture (désactivé si mouvement réduit) ; contenu avec marge intérieure.
- **`dl`** : terme (`dt`) en texte secondaire, graisse normale.
- **Tableaux** (`DataTable`) : en-tête sur `--color-surface`, traits `--color-border-subtle` entre les lignes, `--color-border` sous l'en-tête ; légende à la taille d'un h3 ; chiffres tabulaires.

### 5.3 Composants (`ui/`)

- **`Button`** : `<button>` avec `variant` (`primary`, `secondary` par défaut, `danger`) en `data-variant` ; autres attributs transmis (`type`, `name`, `value`, `formAction`…).
- **`ButtonLink`** : lien `<a>` à l'apparence d'un bouton (`primary`, `secondary`) ; reste un lien (aucun `role`).
- **`Card`** : bloc à fond blanc, bordure `--color-border-subtle`, coins arrondis, marge intérieure.
- **`Tag`** : étiquette avec `tone` (`danger`, `warning`, `success`, `neutral`, `pending`, `info`) et `fill` (`solid` : fond pâle ; `outline` : fond blanc, bordure et texte du ton) ; pastille arrondie.
- **`StatusTag`** (proposition de l'outil) : `Tag` en contour ; non conforme → `danger`, à vérifier → `warning`, aucun problème détecté → `success`, non applicable → `neutral`, non évalué → `pending`.
- **`Notice`** : `variant` (`info` par défaut, `success`, `warning`, `error`) en `data-variant`, liseré et fond du ton ; le texte annonce toujours le type (« Action impossible : … »).
- **`SiteHeader`** : nom de l'outil (lien vers l'accueil) et `nav` « Navigation principale » (« Audits » → `/`, « Nouvel audit » → `/audits/nouveau`) sur la bande bleue ; dessous, bandeau fin au ton `warning` avec le rappel inchangé.
- **`SiteFooter`** : « AllyTandem \<version du moteur> : outil de pré-audit selon le RGAA 4.1.2. »

Les étiquettes des statuts finaux et de l'état de l'audit sont posées par les écrans (UI.1, UI.4 à UI.8) avec `Tag` en plein ; aucune correspondance statut → ton dans `ui/` hors `StatusTag`.

### 5.4 Application immédiate aux écrans

Pour qu'aucun bouton ne reste brut, UI.0 donne déjà leur variante aux boutons existants (sans autre changement des écrans) :

- **principal** : « Lancer l'audit » et « Relancer l'audit », envoi du formulaire d'audit, « Enregistrer », « Terminer l'audit », « Ajouter l'image » ;
- **destructeur** : « Arrêter l'audit », confirmation de suppression du brouillon, « Supprimer » une image ;
- **secondaire** : tous les autres (« Ajouter une page », « Filtrer », « Reprendre la proposition », « Ajouter une non-conformité », « Enregistrer et passer au critère suivant », « Reprendre la relecture »…) ;
- « Action impossible » devient un encadré `error` ;
- **liens d'action en forme de bouton** (ajouté à la demande du développeur, 14 décembre 2026) : « Nouvel audit » de la liste et « Afficher les résultats » (principaux) ; « Modifier », « Supprimer le brouillon », « Actualiser l'avancement », « Voir l'audit en cours », « Consulter le rapport », « Relire la page », « Annuler », « Critère précédent », « Retour à la grille de la page », « Critère suivant », « Liste des audits » des pages introuvables (secondaires). Les liens pris dans une phrase, les liens de tableau (nom d'un audit, critère) et les liens vers des fichiers restent des liens.

La mise en page de chaque écran (cartes, étiquettes, liens en forme de bouton) reste aux étapes UI.1 à UI.9.

## 6. Tests prévus

- `tokens.test.ts` : paires du §5.1 (4,5:1 pour le texte, 3:1 pour les bordures de champ, le focus et le bouton destructeur sur le fond) ; tons au lieu des statuts (test modifié, signalé).
- `components.test.tsx` : `Button` (variante par défaut, attributs transmis), `ButtonLink`, `Card`, `Tag`, `StatusTag` en contour avec son ton, `Notice` et ses variantes, navigation de l'en-tête, version dans le pied de page.
- `structure.test.ts` : 13 composants au lieu de 10 (test modifié, signalé) ; `base.css` donne une règle à chaque élément de formulaire, aux titres 3 et 4, aux blocs dépliables, aux listes et aux classes `field` et `field-error`.
- Intégration (`test/ui.int.test.ts`) :
  - navigation principale sur la liste ;
  - variante de chaque bouton des écrans « Nouvel audit », grille, critère, vue d'ensemble d'un audit terminé ; bouton principal au fond bleu, au moins 44 px de haut ;
  - champ en erreur : bordure rouge après un envoi invalide (sans JavaScript) ;
  - à 320 px, aucun défilement horizontal sur la liste, « Nouvel audit », le critère et le rapport.
- Écrans repassés au moteur : tests existants (aucun constat certain).
- Vérification visuelle : captures avant et après des écrans principaux, à 1280 px et à 320 px.

## 7. Ajustements de la phase du code (14 décembre 2026)

Relevés sur les captures après les premiers styles :

- la légende d'un groupe de champs est dessinée dans la bordure : le bloc qui la suit n'a pas de marge ;
- fil d'Ariane : pas d'espace entre ses éléments (la règle des listes l'aurait décalé) ;
- bouton du champ de fichier à l'apparence d'un bouton secondaire ;
- case à cocher et bouton radio : le libellé reste à côté de la case à 320 px ;
- tableaux : `overflow-wrap: break-word` sur écran large (une colonne ne coupe plus « Non conforme »), `anywhere` sous 40rem pour tenir dans 320 px ;
- `StatusTag` n'a pas de module CSS : il compose `Tag` (exception dans `structure.test.ts`).

Restent aux étapes des écrans : identifiants de page coupés au trait d'union dans les tableaux étroits, bouton « Reprendre la proposition » suivi de son explication sur la même ligne, mise en page de la section « Fin d'audit ».

## 8. Nom et slogan (15 décembre 2026, révisé le 16)

- L'application s'appelle **AllyTandem** depuis le 16 décembre 2026 (avant : « A11yPilot », « A11Y Auditor » jusqu'au 15). Slogan : « L'audit d'accessibilité, à deux avec l'IA. »
- **Pourquoi ce changement** : a11ypilot.com vend un outil d'accessibilité assisté par l'IA, sous le même nom. « Ally » (allié) se lit comme « a11y », et « tandem » dit l'auditeur et l'IA ensemble, l'auditeur au guidon.
- En-tête : nom (lien vers l'accueil), slogan dessous en petit texte, hors du lien. Le rappel « pré-audit » reste : le slogan ne dit pas que l'outil ne fait que proposer.
- Le slogan sert aussi de description du document (`meta description`).
- Partout : titres des écrans, pied de page, rapport, grille exportée, déclaration, paquets (`@allytandem/…`), format des rapports JSON (`allytandem/page-audit`, `allytandem/sample-audit`), dossier du cache (`~/.cache/allytandem/llm`).
- Gardés : la commande `a11y-audit` et les variables `A11Y_…`, qui décrivent le domaine et non le nom du produit.
- Le thème choisi (clair ou sombre) est oublié une fois : son nom dans le navigateur change aussi.
- Déclaration reprise d'une saisie qui cite l'un des anciens noms : la ligne est remplacée, pas doublée.

## 9. Logo et en-tête blanc (15 décembre 2026 ; mode sombre : spec UI.11)

- Le logo remplace le nom écrit dans l'en-tête : image dans le lien vers l'accueil, texte de remplacement « AllyTandem », 48 px de haut. Le slogan reste en texte, dessous.
- **En-tête blanc** au lieu du bleu nuit : le logo a trois couleurs (bleu nuit, bleu vif, vert), qu'une version blanche perdrait, et son bleu nuit disparaîtrait sur le même fond. Les liens de navigation prennent le bleu des liens (`#0b4fa8`).
- Le bleu nuit du logo (environ `#162b4f`) s'accorde à celui des boutons (`--color-accent`, `#1b2a4a`), inchangé.
- Depuis le 16 décembre 2026, le dessin est inchangé et le texte, refait au nouveau nom, dans les deux versions.
- Fichier : `apps/web/public/logo.png` (748 × 168, fond blanc opaque : lisible aussi quand le navigateur impose des couleurs sombres). L'original n'est pas gardé dans le dépôt.
- **Rappel « pré-audit »** : même texte, toujours sous l'en-tête, mais en gris clair (`--color-surface`, texte secondaire, 6,9:1) au lieu du jaune d'avertissement. Sous un en-tête blanc, le jaune ressemblait à une alerte ; le rappel est permanent et ne demande aucune action.
- **Icône d'onglet** : `apps/web/src/app/icon.png` (192 × 192), symbole du logo sans le nom, sur un carré blanc arrondi pour rester visible dans un onglet sombre. Next la déclare lui-même.

## 10. Flèche des listes déroulantes (16 décembre 2026)

- La flèche dessinée par le navigateur est collée au bord du cadre et ignore la marge intérieure du champ. Elle est remplacée (`appearance: none`) par une flèche dessinée dans `base.css`, à 16 px du bord, de la couleur du texte (donc juste dans les deux modes).
- Le texte choisi s'arrête avant la flèche.
- Couleurs imposées par le système (`forced-colors`) : la flèche du navigateur revient, car les dégradés n'y sont pas affichés.
- La liste ouverte reste celle du navigateur.
