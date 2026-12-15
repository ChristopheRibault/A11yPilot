# Étape UI.9 : pages d'état

> Statut : **terminée** (15 décembre 2026). Les quatre recommandations du §4 ont été validées ; précisions de réalisation au §7.

## 1. Rôle

Les pages d'état remplacent un écran quand il n'y a rien à montrer : adresse inconnue, dossier de données non configuré, base absente ou illisible, erreur imprévue. Chacune doit dire **ce qui se passe**, **pourquoi**, et **quoi faire ensuite**.

Fichiers concernés : `app/not-found.tsx`, `app/audits/[id]/not-found.tsx`, `app/_components/DataStateNotice.tsx`, `app/audits/_components/load.ts`. Restent inchangés : les adresses, les statuts HTTP, la règle « une base absente n'est jamais créée par une simple lecture ».

## 2. État actuel (captures du 15 décembre 2026)

Huit cas capturés : adresse inconnue, audit inconnu, critère inconnu, base absente, dossier non configuré (liste, nouvel audit, audit), base corrompue.

**Défauts relevés :**

1. **Message faux** : une page ou un critère inconnu d'un audit **qui existe** affiche « Audit introuvable. Cet audit n'existe pas dans la base ». C'est aussi le cas d'une page non auditable, pour qui en saisit l'adresse.
2. **Titre de document perdu** : ce même écran a pour titre « A11Y Auditor », sans dire que rien n'a été trouvé (critère 8.6).
3. **Base illisible sans issue** : un message technique (« version du RGAA inconnue : 9.9 »), sans explication, sans action et sans lien de retour. Trois causes très différentes ont le même écran : fichier illisible, base plus récente que l'outil, audit corrompu.
4. **Écrans d'audit sans repère** : titre « Audit », pas de fil d'Ariane, alors que « Nouvel audit » en a un dans le même état.
5. **Aucun écran pour une erreur imprévue** : il n'y a pas de fichier `error.tsx`. Next affiche alors son écran par défaut, hors de notre présentation.
6. **Deux présentations** : les 404 sont du texte nu, les autres états des encadrés.

## 3. Suggestions

### 3.1 Présentation commune (recommandé)

Toutes les pages d'état utilisent `EmptyState` sous le titre de niveau 1 : explication, puis actions. Le ton suit la gravité : `neutral` (introuvable, base absente), `warning` (non configuré, base plus récente), `error` (illisible, corrompue, erreur imprévue).

### 3.2 Pages introuvables

| Cas | Titre | Actions |
| --- | --- | --- |
| Adresse inconnue | Page introuvable | Liste des audits |
| Audit inconnu | Audit introuvable | Liste des audits |
| Page ou critère inconnu d'un audit | Page ou critère introuvable | Retour à l'audit, Liste des audits |

- Le troisième écran est nouveau. Texte : « Cet audit n'a pas de page ou de critère à cette adresse, ou la page n'a pas pu être auditée. »
- Si l'audit lui-même est inconnu, une adresse de page ou de critère affiche « Audit introuvable ».
- Le titre du document reprend toujours le titre de l'écran.

### 3.3 Base illisible : un écran par cause (recommandé)

| Cause | Titre | Que faire |
| --- | --- | --- |
| Base plus récente que l'outil | Base créée par une version plus récente | Mettre l'outil à jour ; la base n'a pas été modifiée |
| Fichier illisible | Base d'audits illisible | Vérifier le dossier et les droits ; remettre une sauvegarde |
| Audit corrompu | Audit illisible | Les autres audits restent consultables : lien vers la liste |

Le message technique reste disponible, replié sous « Détail technique ».

- *Alternative* : garder un seul écran et y ajouter seulement une phrase de conseil et le lien vers la liste.

### 3.4 Dossier non configuré et base absente

- **Non configuré** : deux étapes numérotées (ajouter `A11Y_DATA_DIR` au fichier `.env`, relancer l'application), avec l'exemple de ligne à copier.
- **Base absente** : « Créer un audit » devient l'action visible en premier ; la commande de la CLI passe dans un bloc replié « Ou avec la ligne de commande ».
- **Écrans d'audit dans ces états** : fil d'Ariane « Audits › Audit » et lien vers la liste.

### 3.5 Erreur imprévue (recommandé)

Nouveau fichier `app/error.tsx` : « Une erreur est survenue », sans détail technique (Next le masque en production), bouton « Réessayer » et lien « Liste des audits ». Le texte rappelle que les saisies déjà enregistrées sont conservées et que le détail figure dans le terminal de l'application.

- `global-error.tsx`, pour une panne de la mise en page elle-même : écarté. Le cas est très improbable, et le fichier devrait reproduire toute la mise en page.

## 4. Points à trancher

1. **Écran « Page ou critère introuvable »** avec retour à l'audit (§3.2) : recommandé.
2. **Base illisible : un écran par cause**, message technique replié (§3.3) : recommandé.
3. **Écran d'erreur imprévue** (§3.5) : recommandé.
4. **Commande de la CLI repliée** quand la base est absente (§3.4) : recommandé.

## 5. Conception

- **État des données** : `DataState` de type `error` reçoit une cause (`version`, `unreadable`, `corrupt`), tirée du type de l'erreur (`StoreVersionError`, `StoreOpenError`, `StoreCorruptError`), jamais de son texte.
- **Introuvable** : `loadAudit` distingue `AuditNotFoundError` et `ReviewNotFoundError`. Next ne transmet aucune donnée à `not-found.tsx` : la façon de rendre le bon écran et le bon titre, statut 404 gardé, est à vérifier en premier par un test.
- **Titre du document** : une fonction commune aux écrans d'audit, à la place du traitement propre à la vue d'ensemble.
- **Erreur imprévue** : `error.tsx` est un composant client (imposé par Next) ; il importe les composants de `ui/` directement, jamais l'index.
- **Composants** : aucun nouveau prévu ; `EmptyState` accepte plusieurs actions.

### Hors périmètre

Statut HTTP 503 quand la base est illisible (une page Next ne choisit pas son statut), réparation ou sauvegarde de la base, réponses des routes d'images et de preuves.

## 6. Tests

- **Unitaires** : cause de chaque erreur d'ouverture ou de lecture ; texte et actions de chaque état.
- **Intégration** : chaque cas du §3.2 (statut 404, titre de niveau 1, titre du document, cibles des liens), page non auditable comprise ; chaque cause de base illisible ; non configuré et base absente, sur la liste et sur un écran d'audit ; rien ne déborde à 320 px.
- **Erreur imprévue** : composant testé seul, si la provoquer demande d'ajouter à l'application une porte réservée aux tests.
- **Moteur de l'outil** : aucun constat `certain` sur les écrans en statut 200 ; pour les 404, que le collecteur refuse, aucune violation axe.
- **Tests existants à adapter** (seront signalés) : commande de la CLI repliée, titre de l'écran d'un audit corrompu.

## 7. Précisions de réalisation

- **Choix de l'écran 404** : Next affiche le `not-found.tsx` le plus proche du segment qui lève l'erreur. `pages/layout.tsx` vérifie que l'audit existe (`assertAuditExists`) : s'il est inconnu, l'écran du segment parent (« Audit introuvable ») s'affiche ; sinon une page ou un critère inconnu affiche `pages/[pageId]/not-found.tsx`. Le lien « Retour à l'audit » lit l'adresse dans un composant client (`BackToAudit`).
- **Titre du document** : `loadTitle` (`load.ts`) rend le titre de l'écran 404 au lieu de lever l'erreur, dans tous les écrans d'audit.
- **Écrans sans base utilisable** : composant commun `UnavailableScreen` (fil d'Ariane, titre, explication).
- **`EmptyState`** : titre facultatif (les 404 et l'erreur imprévue ont déjà leur titre de niveau 1).
- **Exemple de configuration** : un chemin complet, car `~` n'est pas interprété dans un fichier `.env`.
- **Erreur imprévue testée pour de vrai** : une table supprimée à la main dans la base d'une instance de test ; aucune porte réservée aux tests dans l'application.

**Limites connues :**

- **Sans JavaScript**, un 404 levé par un écran (audit, page ou critère inconnu) et l'erreur imprévue donnent une page vide, avec le bon statut HTTP : Next laisse le navigateur dessiner ces écrans. Ce comportement existait déjà. Une adresse totalement inconnue n'est pas concernée.
- **Rapport d'un audit sans résultats** (brouillon, en cours, interrompu) : l'adresse affiche toujours « Audit introuvable », alors que l'audit existe. Aucun lien de l'application n'y mène.
