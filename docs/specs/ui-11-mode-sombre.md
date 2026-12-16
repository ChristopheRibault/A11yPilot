# Étape UI.11 : mode sombre

> Statut : **étape terminée** (15 décembre 2026) ; spec validée avec les choix du §10, réglage dans l'en-tête à la demande du développeur. Précisions de la phase de code au §12. **Révision du 16 décembre 2026 (§13), terminée** : un interrupteur dessiné remplace la liste « Thème ».

## 1. Rôle

Proposer toute l'application en mode sombre, avec les mêmes exigences de lisibilité qu'en mode clair. Par défaut, l'application suit le réglage du système ; l'utilisateur peut aussi imposer son choix.

## 2. État actuel

- Toutes les couleurs sont des jetons de `tokens.css` ; aucun composant ni écran n'écrit une couleur en dur. Le mode sombre se fait donc surtout **à un seul endroit**.
- Chaque couleur appartient à une paire dont le contraste est vérifié par test (`tokens.test.ts`).
- `base.css` impose `color-scheme: light` : champs, cases à cocher et barres de défilement sont toujours clairs.
- Le logo est opaque, sur fond blanc, et son bleu nuit n'a qu'un contraste de 1,2:1 avec un fond sombre : il lui faut une version adaptée.

## 3. Choix de l'apparence

> Le réglage décrit ici (liste à trois valeurs) est remplacé par l'interrupteur du §13. Le reste de la section est inchangé.

- Trois valeurs : **Système** (par défaut), **Clair**, **Sombre**.
- Une liste déroulante « Thème », à l'étiquette visible, dans l'**en-tête**, après la navigation, sur tous les écrans et **à toutes les tailles**. Sur petit écran, elle passe sur sa propre ligne si la place manque. Le changement est immédiat, sans rechargement.
- Le choix est gardé dans le navigateur (`localStorage`). Il ne part pas vers le serveur : la page d'accueil reste statique et la même pour tous (UI.10).
- **Sans JavaScript**, l'application suit le système, et la liste n'est pas affichée puisqu'elle ne servirait à rien.
- Si le stockage du navigateur est refusé ou contient une valeur inconnue, l'application suit le système, sans erreur.
- **Pas d'éclair blanc au chargement** : un très court script, placé en tête de page, applique le choix enregistré avant le premier affichage.

Pourquoi ne pas suivre seulement le système : certaines personnes utilisent un système sombre mais lisent mal un texte clair sur fond sombre (astigmatisme, par exemple), et inversement.

## 4. Couleurs

Chaque jeton reçoit ses deux valeurs sur la même ligne, avec la fonction CSS `light-dark(clair, sombre)`. Une couleur ne peut donc pas exister dans un mode et manquer dans l'autre. Les valeurs claires ne changent pas.

### 4.1 Fond et texte

| Jeton | Clair (inchangé) | Sombre | Contraste en sombre |
|---|---|---|---|
| `--color-bg` | `#ffffff` | `#121a2b` | |
| `--color-surface` | `#f4f6f9` | `#1b2538` | |
| `--color-text` | `#1e1e1e` | `#e6eaf2` | 14,4:1 sur le fond, 12,7:1 sur la surface |
| `--color-text-muted` | `#555555` | `#a9b4c6` | 8,3:1 ; 7,3:1 |
| `--color-link` | `#0b4fa8` | `#8ab8ff` | 8,6:1 ; 7,6:1 |
| `--color-border` | `#767676` | `#7d8aa0` | 5,0:1 ; 4,4:1 |
| `--color-border-subtle` | `#d5dae2` | `#3a4863` | 1,9:1 (décoratif) |
| `--color-focus` | `#d64d00` | `#ffb054` | 9,6:1 ; 8,5:1 |
| `--color-header-bg`, `-text` | `#ffffff`, `#0b4fa8` | `#121a2b`, `#8ab8ff` | 8,6:1 |

Le fond est un bleu nuit très foncé, accordé au logo, plutôt qu'un noir pur : un texte clair sur noir fatigue davantage et paraît baver pour certains lecteurs.

### 4.2 Actions

| Jeton | Clair (inchangé) | Sombre | Contraste en sombre |
|---|---|---|---|
| `--color-accent` | `#1b2a4a` | `#a9c7ff` | 10,2:1 sur le fond |
| `--color-accent-hover` | `#2b3f6b` | `#c9dcff` | |
| `--color-accent-text` | `#ffffff` | `#121a2b` | 10,2:1 ; 12,5:1 au survol |
| `--color-danger-strong` | `#b42318` | `#ff9a8f` | 8,5:1 |
| `--color-danger-strong-hover` | `#8f1c13` | `#ffb9b1` | 10,6:1 |

Le bouton principal devient donc **clair à texte foncé** : le bleu nuit des boutons disparaîtrait sur le fond sombre.

### 4.3 Tons des étiquettes et des encadrés

| Ton | Fond sombre | Texte sombre | Contraste |
|---|---|---|---|
| `danger` | `#4a1c1c` | `#ffb4ab` | 8,4:1 |
| `warning` | `#43330a` | `#f5d38a` | 8,5:1 |
| `success` | `#173d22` | `#9fdcae` | 7,7:1 |
| `neutral` | `#2c3647` | `#cdd5e1` | 8,2:1 |
| `pending` | `#36264f` | `#d3bdf5` | 8,0:1 |
| `info` | `#17335c` | `#a9cbff` | 7,6:1 |

Les étiquettes en contour posent le même texte sur le fond de la page : 10,2:1 au moins. L'anneau de focus garde au moins 6,7:1 sur chacun de ces fonds.

### 4.4 Une règle de contraste qui change

Le test actuel exige que l'anneau de focus contraste avec la couleur d'accent, héritage de l'ancien en-tête bleu nuit. En sombre, l'orange de l'anneau et le bleu clair d'un bouton n'ont que 1,1:1. Cela ne gêne pas la lecture : l'anneau est **détaché** du bouton de 2 px, il est donc entouré par le fond de la page, avec lequel il a 9,6:1.

La paire focus / accent n'est donc plus exigée **en sombre** ; elle est remplacée par un test qui garde ce détachement (`--focus-offset` d'au moins 2 px). En clair, rien ne change.

## 5. Images

- **Logo** : une version sombre, `public/logo-sombre.png`, tirée du logo actuel. Le bleu nuit devient blanc cassé (`#e6eaf2`), le bleu vif est éclairci (3,8:1 sinon), le vert reste, et le fond devient transparent. Une seule des deux versions est affichée, et une seule est lue par un lecteur d'écran.
- **Icône d'onglet** : inchangée, son carré blanc la rend visible partout.
- **Captures de preuve et images de l'auditeur** : **jamais modifiées**. Ce sont des preuves ; assombrir une capture fausserait un constat de contraste. Elles gardent une bordure qui les détache du fond.

## 6. Ce qui reste toujours clair

- **L'impression**, même depuis le mode sombre.
- **Le rapport HTML et la déclaration téléchargés** : ce sont des documents à transmettre, qui doivent avoir le même aspect chez tous.

## 7. Tests

- **Jetons** : les deux valeurs de chaque couleur au bon format ; **toutes les paires vérifiées dans les deux modes** (§4.4 excepté) ; valeurs claires inchangées.
- **Pas de couleur en dur** hors de `tokens.css`, pour que tout nouvel écran fonctionne dans les deux modes.
- **En-tête** : liste « Thème » visible et rien ne déborde à 320 px, même avec une police large.
- **Choix** : système suivi par défaut ; choix appliqué tout de suite, gardé après rechargement et d'un écran à l'autre ; retour à « Système » ; valeur inconnue ou stockage refusé ; choix appliqué avant le premier affichage ; liste absente sans JavaScript.
- **Logo** : la bonne version dans chaque mode, un seul nom accessible pour le lien vers l'accueil.
- **Accessibilité** : chaque type d'écran passé à axe-core **en mode sombre** (contrastes calculés par le navigateur) ; liste des audits, accueil et écran d'un critère passés au moteur complet en sombre. Aucun constat « non conforme ».
- **Impression** : fond clair avec le mode sombre choisi.
- **À l'œil** : captures de chaque type d'écran en sombre, à 1280 px et 320 px.

**Tests existants modifiés** : `tokens.test.ts` (lecture des deux valeurs, §4.4) et les tests de l'en-tête (deux versions du logo). Les outils de test ouvrent une page en mode clair, sauf demande contraire.

## 8. Point technique vérifié avant les tests

Next transforme les feuilles de style à la construction et peut réécrire `light-dark()` pour d'anciens navigateurs. Essai du 15 décembre 2026 sur l'application construite : les douze combinaisons (système clair ou sombre ; choix absent, clair ou sombre ; écran ou impression) donnent le bon résultat. Pas de repli nécessaire.

Sans réécriture, `light-dark()` demande un navigateur de mi-2024 ou plus récent (Chrome 123, Firefox 120, Safari 17.5).

## 9. Hors périmètre

- Garder l'apparence dans le compte de l'utilisateur : à faire avec les comptes.
- Mode à contraste renforcé ; les couleurs imposées par le système continuent de fonctionner.
- **Auditer le mode sombre des sites** : aujourd'hui, le moteur n'examine que l'affichage clair d'une page. Un site peut avoir des contrastes corrects en clair et insuffisants en sombre. C'est une vraie piste pour l'outil, à traiter comme une étape du moteur.

## 10. Choix validés

1. **Trois valeurs, « Système » par défaut** (§3). *Écarté* : suivre seulement le système (plus simple, mais sans choix) ; deux valeurs clair / sombre (on ne pourrait plus revenir au système).
2. **Réglage dans l'en-tête**, même sur petit écran (choix du développeur ; la spec proposait le pied de page). Si la place vient à manquer, la navigation et le réglage passeront dans un menu dépliant, dans une étape à part.
3. **Fond bleu nuit** (§4.1) et **boutons principaux clairs** (§4.2).
4. **Version sombre du logo faite par recoloration** (§5). Si tu préfères la dessiner toi-même, fournis un PNG à fond transparent et il prendra sa place.

## 11. Documentation à mettre à jour en fin d'étape

`docs/plan.md`, « État actuel » et points d'attention de `CLAUDE.md` (toute couleur passe par un jeton à deux valeurs), spec UI.0 (renvoi), une ligne dans la section « Application web » du README.

## 12. Précisions de la phase de code

- Le thème est porté par l'attribut `data-theme` de l'élément `html` (`system`, `light`, `dark`), posé par le script de tête (`THEME_SCRIPT`, `ui/theme.ts`). Sans JavaScript, l'attribut est absent et la feuille de style masque le réglage.
- **Écrans dessinés par le navigateur seul** (404 d'un audit, erreur imprévue) : Next n'y exécute pas le script de tête. `ThemeSelect` applique alors le choix gardé ; un bref affichage au thème du système reste possible. Test ajouté.
- Les deux logos sont dans la page et la feuille de style n'en affiche qu'un ; la version sombre n'est chargée que si elle sert (`loading="lazy"`). Son bleu vif est éclairci (`#5ca4ff`).
- À 320 px, le réglage passe sur sa propre ligne, aligné à droite comme la navigation.

## 13. Révision : un interrupteur à la place de la liste (16 décembre 2026)

Demande du développeur : un interrupteur avec une icône de soleil et une icône de lune, sans l'option « Système ».

### 13.1 Comportement

- **Deux positions** : clair (soleil) et sombre (lune). Un clic, Entrée ou Espace change le thème aussitôt.
- **Tant que l'utilisateur n'y touche pas**, l'application suit le système, et l'interrupteur montre le thème réellement affiché. Si le système change pendant la visite, la page et l'interrupteur suivent.
- **Dès qu'il y touche**, son choix est gardé dans le navigateur et l'emporte sur le système, même s'il est identique à celui du système.
- **Pas de retour au suivi du système** dans l'interface : il faut effacer les données du site dans le navigateur. C'est la conséquence directe des deux positions.
- **Sans JavaScript** : thème du système, interrupteur masqué (inchangé).
- Stockage refusé ou valeur inconnue : thème du système, sans erreur ; l'interrupteur agit alors pour l'écran en cours (inchangé).
- Un choix « Clair » ou « Sombre » déjà enregistré avec la liste reste valable.

### 13.2 Apparence

D'après le modèle fourni par le développeur :

- **Clair** : piste bleu ciel avec trois nuages, pastille jaune (le soleil) à gauche.
- **Sombre** : piste bleu nuit avec des étoiles et une colline, pastille ivoire avec des cratères (la lune) à droite.
- **Texte toujours visible** : « Mode clair » ou « Mode sombre », selon le thème affiché. Il est à côté du dessin sur grand écran, et dessous sur petit écran (moins de 40rem), pour prendre moins de largeur. Pas d'infobulle : le texte la rend inutile.
- Tout est dessiné en un seul SVG dans le composant, sans image ni dépendance. Ses couleurs sont trois jetons à deux valeurs : piste, pastille, détails.
- La piste a un contour (`--color-border`), car le bleu nuit se confondrait avec l'en-tête sombre. Pastille et piste : contraste d'au moins 3:1 dans les deux modes. Le bleu ciel est donc un peu plus foncé que sur le modèle.
- La position de la pastille, le décor et le texte sont choisis par la feuille de style, d'après le thème : ils sont justes dès le premier affichage.
- Glissement court de la pastille, supprimé si l'utilisateur demande moins d'animations.
- Zone cliquable d'au moins 44 px de haut, texte compris.

### 13.3 Accessibilité

- Élément `button` ordinaire, nommé « Mode clair (passer en mode sombre) » ou « Mode sombre (passer en mode clair) ». Le texte visible est le début du nom (critère 11.9) ; la suite, masquée visuellement, dit ce que fait le bouton.
- *Écarté* : `role="switch"` avec `aria-checked`. Ce rôle demande un nom fixe, l'état étant annoncé à part ; avec un texte qui change, un lecteur d'écran dirait « Mode clair, désactivé ».
- Le nom est juste même avant le démarrage de React, puisqu'il suit la feuille de style.
- Le dessin est décoratif (`aria-hidden`).

### 13.4 Code et tests

- `ThemeSelect` devient `ThemeSwitch` ; `theme.ts` garde `system` comme valeur interne (« aucun choix »), jamais proposée.
- **Tests modifiés** :
  - `theme.int.test.ts` : actions et lectures par l'interrupteur ; le retour à « Système » disparaît ; ajout du suivi du système tant que rien n'est choisi, d'un choix identique au système qui reste fixe, du clavier, de la position de la pastille et de celle du texte ;
  - `components.test.tsx` : les deux textes et le dessin décoratif ;
  - `tokens.test.ts` : paires des trois nouveaux jetons ;
  - `ui.int.test.ts` : la flèche des listes est vérifiée sur « Type de page » seulement ; l'interrupteur ne compte pas dans les variantes de boutons.
- L'interrupteur est masqué à l'impression, comme les autres boutons.
- À mettre à jour en fin d'étape : README (« réglage Thème »), `CLAUDE.md`.

### 13.5 Précisions de la phase de code

- Le complément du nom est entre parenthèses : après une virgule, le navigateur ajoutait une espace (« Mode clair , passer… »), car le texte masqué est positionné à part.
- `finish.int.test.ts` compte les boutons visibles du rapport : 5 au lieu de 4 à l'écran, toujours aucun à l'impression.
- Couleurs imposées par le système : le dessin garde ses couleurs, le texte et le contour prennent celles du système.

### 13.6 Choix validés

1. **Choix définitif dès le premier clic** (§13.1). *Écarté* : reprendre le suivi du système quand le choix lui redevient identique ; le thème pourrait alors changer tout seul le soir, sans que l'utilisateur comprenne pourquoi.
2. **Dessin et texte du modèle**, texte placé selon la largeur (§13.2).
