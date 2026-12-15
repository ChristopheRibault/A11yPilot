# Étape UI.2 : nouvel audit et modification

> Statut : **étape terminée** (14 décembre 2026) : toutes les suggestions sont retenues, facultatives comprises ; aides des champs de page données une seule fois (choix 4).

## 1. Rôle

Rendre agréable le formulaire de création et de modification d'un audit, premier écran de la démonstration après la liste. Il s'appuie sur le socle de UI.0 et sur les composants de UI.1 (`PageHeader`, `SecondaryLine`).

Écrans concernés : `/audits/nouveau` et `/audits/<id>/modifier`. Ils partagent le formulaire `app/audits/_components/AuditForm.tsx` et les champs de `fields.tsx` (aussi utilisés par l'écran d'un critère, étape UI.6).

Le comportement ne change pas (envoi sans JavaScript, « Ajouter une page », lignes vides ignorées, 50 pages au plus, erreurs gardées en mémoire), sauf le nombre de lignes vides au départ (3 au lieu de 5, §4).

## 2. État actuel (captures du 14 décembre 2026, après UI.1)

Le formulaire est une seule colonne :
- nom de l'audit, auditeur ;
- groupe « Pages de l'échantillon » qui contient 5 groupes « Page 1 » à « Page 5 », de trois champs chacun (adresse, libellé, type de page) ;
- « Ajouter une page » ;
- la phrase sur l'IA (ou la case « Ne pas utiliser l'IA ») ;
- le bouton d'envoi.

**Défauts relevés :**
1. **Formulaire très long** : 15 champs empilés pour les pages, plus de 2 000 px de haut à 1280 px. Sur grand écran, chaque champ n'occupe que la moitié de la largeur, et le reste est vide.
2. **Cadres imbriqués** : le groupe des pages et chaque groupe « Page n » ont une bordure ; la légende du groupe extérieur est serrée contre la première ligne.
3. **Aucune structure visible** : rien ne sépare « informations de l'audit », « pages » et « options » ; pas de titre de section.
4. **Récapitulatif d'erreurs sans style** : le cadre orange vu sur la capture est l'indicateur de focus (le récapitulatif reçoit le focus), pas une mise en forme. Il ne ressemble pas aux encadrés « erreur » de UI.0.
5. **IA** : une phrase simple quand elle n'est pas configurée, une case isolée sinon ; rien n'explique ce que fait l'IA ni ce qui est envoyé au fournisseur.
6. **Pas d'aide à la saisie** : rien n'indique le format attendu de l'adresse (exemple), à quoi sert le libellé, ni pourquoi choisir un type de page.
7. **Pas de sortie** : aucun lien « Annuler » ; seul le fil d'Ariane permet de revenir.
8. **Retirer une page** : aucune indication (il faut vider l'adresse : les lignes vides sont ignorées).

## 3. Suggestions

### 3.1 Sections titrées (recommandé)

Trois sections, chacune avec un titre de niveau 2 :
1. **« Informations »** : nom de l'audit, auditeur.
2. **« Pages de l'échantillon »** : explication courte, puis les pages, puis « Ajouter une page ».
3. **« Intelligence artificielle »** : case « Ne pas utiliser l'IA » avec son explication, ou encadré `info` « L'IA n'est pas configurée : l'audit sera fait sans elle. ».

Pour les pages, le groupe garde sa légende (lue par les technologies d'assistance) mais perd son cadre : le titre de la section suffit à l'œil.
- *Alternative écartée* : formulaire en plusieurs étapes (assistant). Plus de navigation et d'états à gérer, pour un formulaire de trois parties.

### 3.2 Une page par ligne sur grand écran (recommandé)

Chaque page devient une carte légère (fond `surface`, sans bordure épaisse) :
- titre « Page 1 » (légende du groupe) ;
- sur grand écran : **Adresse** (large) | **Libellé** | **Type de page** sur une ligne ;
- sous 48rem : les trois champs empilés, comme aujourd'hui.

Le formulaire passe d'environ 2 100 px à environ 1 100 px de haut à 1280 px.
- *Alternative écartée* : un tableau de saisie (une ligne par page, en-têtes de colonnes). Compact, mais les étiquettes de chaque champ deviendraient les en-têtes de colonnes : plus fragile à 320 px et pour les lecteurs d'écran.

### 3.3 Aides à la saisie

Texte d'aide sous l'étiquette, relié au champ par `aria-describedby` (avec l'erreur s'il y en a une) :
- Nom : « Par exemple le nom du site ou du service audité. »
- Adresse : « Adresse complète, par exemple https://exemple.fr/contact. »
- Libellé : « Nom court affiché dans la grille et le rapport ; sinon le titre de la page. »
- Type de page : « Pages attendues dans l'échantillon du RGAA : accueil, contact, mentions légales… »
- Explication du groupe des pages : « Indiquez au moins une adresse, 50 au plus. Pour retirer une page, videz son adresse. »

Pour éviter de répéter l'aide cinq fois, l'aide de l'adresse, du libellé et du type n'est donnée **qu'une fois**, dans l'explication du groupe (« Adresse : … ; libellé : … ; type : … ») ; les champs de chaque page n'ont que leur étiquette. *À trancher (§4, choix 4).*

### 3.4 Récapitulatif d'erreurs

Mise en forme d'un encadré `error` de UI.0 (fond rouge pâle, liseré à gauche), titre et liste de liens inchangés. Le comportement reste le même (focus à l'arrivée, liens vers les champs).

### 3.5 Barre d'actions

En bas du formulaire : bouton principal (« Créer le brouillon » ou « Enregistrer »), puis lien secondaire « Annuler » :
- nouvel audit : retour à la liste ;
- modification : retour à la vue d'ensemble de l'audit.

### 3.6 Suggestions facultatives

- **Nombre de lignes au départ** : 5 lignes vides aujourd'hui. On pourrait en afficher 3 (« Ajouter une page » en ajoute). *Change le comportement* (tests de 5.2 à adapter) ; utile si on veut un formulaire plus court encore.
- **En-tête de la modification** : `PageHeader` « Modifier « Jardin botanique » » avec un rappel en texte secondaire (« Brouillon : l'audit n'est pas encore lancé. » ou « Audit interrompu : il sera relancé depuis le début. » ; un audit interrompu n'a pas de résultats partiels, ils ne sont enregistrés qu'à la fin).
- **Remplissage automatique du libellé** depuis le titre de la page : écarté (il faudrait charger la page à la saisie).

## 4. Choix retenus

1. Trois sections titrées (niveau 2) : « Informations », « Pages de l'échantillon », « Intelligence artificielle ».
2. Une page par ligne sur grand écran, dans une carte légère ; champs empilés sous 48rem.
3. Aides à la saisie (§3.3).
4. Aides des champs de page données **une seule fois**, dans l'explication de la section ; le nom de l'audit a son aide sous l'étiquette.
5. Récapitulatif d'erreurs en encadré d'erreur.
6. Lien « Annuler » (secondaire) à côté du bouton principal : liste des audits, ou vue d'ensemble de l'audit modifié.
7. **3 lignes vides au départ** au lieu de 5.
8. Rappel de l'état sous le titre de « Modifier » : « Brouillon : l'audit n'est pas encore lancé. », « Audit interrompu : il sera relancé depuis le début. ».

## 5. Conception

### 5.1 Service

- `INITIAL_PAGE_ROWS` passe à 3 (lignes complétées jusqu'à 3).
- `getEditForm` renvoie aussi `stateNote` (choix 8).

### 5.2 Composants (`ui/`)

- `FormSection` : section titrée (`h2`, `aria-labelledby`), explication facultative sous le titre.
- `FieldGroup` : groupe de champs (`fieldset` et sa légende) en carte légère (fond `surface`, sans bordure) ; option `row` : champs sur une ligne au-delà de 48rem, le premier plus large.
- `ErrorSummary` : encadré d'erreur (couleurs du ton `danger`, liseré à gauche), titre de niveau 2, liste de liens ; reçoit le focus comme avant. Le comportement (focus, liens) reste dans `app/audits/_components/fields.tsx`, qui l'utilise.
- `FormActions` : rangée de boutons en bas d'un formulaire (passe à la ligne si la place manque).
- `base.css` : `.field-hint` (aide d'un champ, texte secondaire).

### 5.3 Formulaire

- `TextField` reçoit `hint` : texte d'aide sous l'étiquette (`<id>-aide`), relié par `aria-describedby` avec l'erreur éventuelle (`<id>-aide <id>-erreur`).
- Nom : aide « Par exemple le nom du site ou du service audité. »
- Section « Pages de l'échantillon » : explication « Indiquez au moins une adresse, 50 au plus. Pour retirer une page, videz son adresse. », puis la liste des aides : adresse complète (par exemple https://exemple.fr/contact) ; libellé : nom court affiché dans la grille et le rapport, sinon le titre de la page ; type : pages attendues dans l'échantillon du RGAA (accueil, contact, mentions légales…). Le groupe extérieur « Pages de l'échantillon » disparaît (le titre de section le remplace) ; chaque page reste un groupe « Page n ».
- Section « Intelligence artificielle » : case « Ne pas utiliser l'IA » et son aide (« L'IA juge la pertinence des alternatives d'images, des intitulés de liens, du titre de la page et des étiquettes de champs. Seuls ces extraits sont envoyés au fournisseur. »), ou encadré `info` « L'IA n'est pas configurée : l'audit sera fait sans elle. ».
- `FormActions` : bouton principal et lien « Annuler ».
- Écrans : `PageHeader` pour le titre ; rappel de l'état sous le titre de « Modifier ».

## 6. Tests

Unitaires :
- `audit-form.test.ts` : 3 lignes au départ (modifié, signalé).
- `drafts.test.ts` : 3 lignes dans « Modifier » (modifié, signalé) ; `stateNote` d'un brouillon et d'un audit interrompu.
- `components.test.tsx` : `FormSection`, `FieldGroup`, `ErrorSummary`, `FormActions`.
- `structure.test.ts` : 20 composants (modifié, signalé) ; `.field-hint` dans la couche `base`.

Intégration :
- `creation.int.test.ts` : 3 groupes « Page n » (modifié, signalé) ; sections titrées ; aide du nom reliée au champ ; « Annuler » des deux écrans ; rappel de l'état ; l'erreur du nom est retrouvée parmi les identifiants de `aria-describedby` (modifié, signalé).
- `ui.int.test.ts` : récapitulatif d'erreurs sur fond d'erreur ; champs d'une page sur une ligne à 1280 px, empilés à 320 px ; erreur du champ retrouvée parmi les identifiants de `aria-describedby` (modifié, signalé).
- Écrans repassés au moteur de l'outil (tests existants) ; 320 px sans débordement.

## 7. Ajustements de la phase de code

1. **Message d'erreur sorti de son champ** (défaut d'avant UI.2, révélé par la disposition en ligne) : `FieldMessage` rendait un `p` dans le `p.field` du champ ; le navigateur fermait le bloc du champ avant le message, qui devenait un élément à part (écart sous les champs en erreur, message dans une autre colonne de la carte). Le message est désormais un `span` (`.field-error` en `display: block`). Test ajouté (`ui.int.test.ts` : le message est dans le bloc de son champ). Vaut aussi pour l'écran d'un critère et les images de l'auditeur.
2. **Contraste** : les liens du récapitulatif sont sur le fond d'erreur ; la paire `--color-link` / `--color-danger-bg` est ajoutée à `tokens.test.ts`.
3. **Première section** sans trait au-dessus (le trait ne sépare que les sections entre elles).
4. Test modifié en plus de ceux prévus (signalé) : `audit-form.test.ts`, formulaire prérempli depuis un brouillon (lignes complétées jusqu'à 3).
5. La variante « IA configurée » (case et aide) n'a pas de capture : les instances de test n'ont pas d'IA ; elle est couverte par les tests existants de la case.

## 8. « Ajouter une page » sans rechargement (demande du 14 décembre 2026, après la fin de l'étape)

Constat du développeur : « Ajouter une page » recharge l'écran, qui revient en haut. Cause : le bouton envoie le formulaire, le serveur le réaffiche avec une ligne de plus.

- **Avec JavaScript** : les lignes de pages deviennent un composant client (`PageRows`). Le bouton ajoute une ligne vierge sur place, sans envoi ; la position de la page ne change pas et le focus va dans l'adresse de la nouvelle ligne. Au-delà de 50 lignes, rien n'est ajouté (comme côté serveur).
- **Sans JavaScript**, ou avant la prise en charge par React : le bouton envoie toujours le formulaire ; à l'arrivée, l'adresse de la ligne ajoutée reçoit le focus (`autofocus`), et le navigateur s'y place au lieu du haut de la page.
- Code : `PageRows.tsx` (client, imports directs des composants de `ui/`), `_lib/intents.ts` (valeur `ADD_PAGE_INTENT`, importable côté client), `TextField` option `focusOnLoad`, `formStateFrom` renvoie `focusRow`, constantes `MAX_FORM_PAGES` et `BLANK_PAGE_TYPE` exportées par le service.
- Tests (`creation.int.test.ts`) : le test « sans JavaScript » est rendu explicite (`javaScript: false`, modifié, signalé) et vérifie le focus sur la ligne ajoutée ; nouveau test avec JavaScript : ligne ajoutée sans changement d'adresse, défilement conservé, focus dans la nouvelle adresse, ligne envoyée avec le formulaire.
- Même comportement à prévoir pour « Ajouter une non-conformité » (écran d'un critère, UI.6).

## 9. Retirer une page et changer l'ordre (demande du 14 décembre 2026)

Demande du développeur : une croix en haut à droite de la carte d'une page pour la retirer, et un moyen de changer l'ordre des pages.

### 9.1 Interface

En haut à droite de chaque carte, trois boutons à icône (composant `IconButton` : carré de 44 px, icône masquée aux technologies d'assistance, libellé complet en texte masqué) :
- ↑ « Monter la page n » (absent sur la première ligne) ;
- ↓ « Descendre la page n » (absent sur la dernière) ;
- × « Retirer la page n » (absent s'il ne reste qu'une ligne).

*Alternative écartée* : le glisser-déposer. Il est inutilisable au clavier et demanderait de toute façon une alternative ; des boutons suffisent pour un échantillon de quelques pages.

### 9.2 Avec JavaScript

Changement sur place, sans envoi :
- chaque ligne garde une clé stable : les champs suivent leur ligne quand elle se déplace, puis leurs noms (`page-<n>-…`) et la légende « Page n » sont renumérotés ;
- **focus** : après « Monter » ou « Descendre », il reste sur le même bouton de la ligne déplacée (sur l'autre bouton de déplacement si celui-ci a disparu en haut ou en bas de la liste) ; après « Retirer », il va dans l'adresse de la ligne qui prend la place, ou de la précédente si la ligne retirée était la dernière ;
- **annonce** dans une zone de statut (`role="status"`) : « Page 2 retirée. », « Page 2 déplacée en position 1. ».

Les erreurs affichées sous les champs suivent leur ligne ; le récapitulatif en tête reste celui du dernier envoi.

### 9.3 Sans JavaScript

Les boutons envoient le formulaire avec `intent` = `retirer:<i>`, `monter:<i>` ou `descendre:<i>` (`i` compté à partir de 0). Le serveur applique l'action (`parseRowIntent`, `applyRowAction`, purs) et réaffiche le formulaire :
- les lignes ne sont pas complétées jusqu'à 3 après une action (sinon une ligne retirée réapparaîtrait vide) ;
- le focus va dans l'adresse de la ligne déplacée, ou de celle qui prend la place de la ligne retirée (`autofocus`).

### 9.4 Tests

- Unitaires (`audit-form.test.ts`) : lecture des intentions (valeurs invalides ignorées) ; retrait, montée, descente, actions impossibles sans effet (première ligne qui monte, dernière qui descend, dernière ligne restante) ; `formRows` sans complément.
- Composants : `IconButton` (libellé masqué, icône `aria-hidden`), `FieldGroup` (actions en tête de carte). `structure.test.ts` : 21 composants (modifié, signalé).
- Intégration (`creation.int.test.ts`), avec et sans JavaScript : retrait (les lignes suivantes remontent, focus, annonce), déplacement (valeurs échangées, focus, annonce), ordre gardé dans le brouillon enregistré ; boutons absents en début et fin de liste.

### 9.5 Ajustements de la phase de code

- « Ajouter une page » est aussi annoncé dans la zone de statut (« Page 4 ajoutée. »).
- Explication de la section : « Pour retirer une page, videz son adresse. » devient « Les boutons de chaque page la montent, la descendent ou la retirent ; une page sans adresse est ignorée. » (test modifié, signalé).
- `IconButton` porte `data-variant="icon"` ; le test de UI.0 qui vérifie la variante de chaque bouton écarte ces boutons (modifié, signalé), testés à part.
- Classe utilitaire `.visually-hidden` dans `base.css` (zone de statut).
- `formRows` reçoit l'option `pad` ; l'état gardé entre deux envois reçoit `rowFocus`.
- Sans JavaScript, `autofocus` s'applique au rendu qui suit le chargement : les tests attendent le focus (`expect.poll`).

