# Étape UI.3 : suppression d'un brouillon

> Statut : **étape terminée** (14 décembre 2026) : toutes les suggestions sont retenues ; message après la suppression en zone de statut.

## 1. Rôle

Rendre claire et rassurante la confirmation de la suppression d'un brouillon (`/audits/<id>/supprimer`). On doit voir sans hésiter **quel** audit va disparaître et **que** l'action est définitive.

Écran concerné : `app/audits/[id]/supprimer/page.tsx`. Le comportement reste le même (page de confirmation, pas de boîte de dialogue ; envoi `POST`, retour à la liste ; brouillon seulement, sinon retour à la vue d'ensemble), sauf choix contraire au §4.

## 2. État actuel (captures du 14 décembre 2026, après UI.2)

Fil d'Ariane, titre « Supprimer le brouillon « Jardin botanique » ? », une phrase (« Le brouillon et ses pages prévues seront supprimés. Cette action est définitive. »), puis « Supprimer définitivement » (rouge) et « Annuler ».

**Défauts relevés :**
1. **Boutons collés** : 4 px entre « Supprimer définitivement » et « Annuler » à 1280 px ; empilés sans écart à 320 px.
2. **Guillemets coupés** : à 320 px, « « » reste seul en fin de ligne, le nom passe à la ligne suivante. En français, les guillemets sont séparés du texte par une espace insécable (de même avant « ? »). Le défaut existe aussi dans « Modifier « … » » et partout où un nom est cité entre guillemets.
3. **Rien ne rappelle ce qui sera supprimé** : seul le nom figure dans le titre ; ni date de création, ni auditeur, ni pages prévues. Deux brouillons de même nom sont indiscernables.
4. **L'avertissement est une phrase ordinaire** : « Cette action est définitive » ne ressort pas.
5. **Aucun retour après la suppression** : on revient à la liste sans message ; on ne sait pas si l'action a réussi.

## 3. Suggestions

### 3.1 Récapitulatif du brouillon (recommandé)

Une carte (`Card`) sous le titre, en liste de définitions :
- Nom : « Jardin botanique » ;
- Créé le : « 14 décembre 2026 à 18:00 » ;
- Auditeur : « Camille » (ligne absente s'il n'est pas connu) ;
- Pages prévues : « 2 pages » puis la liste des adresses (5 au plus, puis « et 3 autres »).

### 3.2 Avertissement en encadré

Encadré `warning` (UI.0) : « Cette action est définitive : le brouillon et ses pages prévues seront supprimés. » Le texte annonce le type, la couleur l'accompagne.
- *Alternative écartée* : encadré `error` (rouge). Rien n'est en erreur ; le rouge reste réservé au bouton destructeur.

### 3.3 Actions

`FormActions` (UI.2) : « Supprimer définitivement » (destructeur) puis « Annuler » (secondaire), avec l'écart commun ; à 320 px, chacun sur sa ligne avec un écart.
- *Alternative écartée* : « Annuler » en premier. Les autres formulaires mettent l'action principale en premier ; on garde la même règle.

### 3.4 Guillemets français

Fonction commune `quoted(text)` : « « Jardin botanique » » avec espaces insécables à l'intérieur des guillemets. Utilisée dans le titre de cet écran, son titre de document, et les titres « Modifier « … » » (UI.2). Espace insécable aussi avant « ? » dans le titre.

### 3.5 Message après la suppression

Retour à la liste avec un encadré `success` : « Brouillon « Jardin botanique » supprimé. » Le message passe par le mécanisme existant des messages gardés entre deux requêtes (`server/flash.ts`, jeton dans l'adresse), comme les autres retours d'action.
- La région du message reçoit le focus à l'arrivée, ou est une zone de statut : *à trancher* ; recommandé : **zone de statut** (`role="status"`), le focus reste en haut de page comme pour tout chargement.

## 4. Choix retenus

1. Récapitulatif du brouillon en carte (§3.1).
2. Avertissement en encadré `warning` (§3.2).
3. Actions espacées (`FormActions`), bouton destructeur en premier (§3.3).
4. Guillemets français avec espaces insécables, ici et dans « Modifier » (§3.4).
5. Message « Brouillon « … » supprimé. » sur la liste, en zone de statut (§3.5).

## 5. Conception

### 5.1 Service

- `quoted(text)` (`format.ts`) : `«` + espace insécable + texte + espace insécable + `»`.
- `getDeleteScreen(ctx, id)` (`drafts.ts`) : `{ title, deletable, dateLabel, auditor, pagesLabel, pages, morePages }` ; `pagesLabel` « 1 page prévue », « 2 pages prévues » ; `pages` : les 5 premières adresses ; `morePages` : « et 3 autres » (« et 1 autre »), `null` sinon ; audit inconnu → `AuditNotFoundError`.
- `deleteAudit` renvoie le titre de l'audit supprimé ; l'envoi redirige vers `/?message=<jeton>` (message gardé par `server/flash.ts`).
- `listNotice(searchParams)` (écran de liste) : message gardé, ou `null`.

### 5.2 Écran de suppression

- `PageHeader` : « Supprimer le brouillon « Jardin botanique » ? » (espaces insécables dans les guillemets et avant « ? ») ; même titre de document.
- `Notice` `warning` : « Cette action est définitive : le brouillon et ses pages prévues seront supprimés. »
- `Card` : liste de définitions Nom, Créé le, Auditeur (si connu), Pages prévues (libellé puis liste des adresses, et « et n autres »).
- `FormActions` : « Supprimer définitivement » (`danger`), « Annuler » (secondaire).

### 5.3 Liste des audits

Sous l'en-tête, encadré `success` dans une zone de statut (`role="status"`) : « Brouillon « Jardin botanique » supprimé. » quand l'adresse porte le jeton du message.

### 5.4 Guillemets ailleurs

Titre et titre de document de « Modifier « … » » (UI.2) écrits avec `quoted`.

## 6. Tests

- Unitaires : `quoted` ; `getDeleteScreen` (champs, pluriels, 5 adresses et « et n autres », auditeur absent, audit inconnu) ; `deleteAudit` renvoie le titre.
- Intégration (`creation.int.test.ts`) : titre de l'écran et titre de document avec espaces insécables (modifiés, signalés) ; avertissement ; récapitulatif ; actions ; message de la liste en zone de statut après la suppression ; « Modifier » : titre avec espaces insécables (modifié, signalé). `ui.int.test.ts` : 320 px sans débordement, guillemet ouvrant jamais seul en fin de ligne.
- Écran repassé au moteur de l'outil (tests existants).

## 7. Ajustements de la phase de code

1. `deleteAudit` lit l'audit avant de le supprimer (titre rendu) ; un audit inconnu lève toujours `AuditNotFoundError`.
2. Constante `NBSP` (espace insécable, écrite `\u00a0`) exportée par les services avec `quoted` : une espace insécable écrite telle quelle dans le code est refusée par ESLint (`no-irregular-whitespace`).
3. La zone de statut de la liste est toujours présente (vide sans message), pour que le message soit annoncé à coup sûr.
4. Test modifié en plus de ceux prévus (signalé) : la suppression attend l'adresse `/?message=…` au lieu de `/` (`creation.int.test.ts`).

