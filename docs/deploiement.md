# Déployer AllyTandem sur un serveur

Pour une **mise en ligne privée** : quelques personnes invitées, un seul serveur. Ce n'est pas une installation ouverte au public : tous les invités voient et modifient tous les audits. Les choix sont expliqués dans la [spec 6.1](specs/6.1-mise-en-ligne-privee.md).

Les commandes se lancent **sur le serveur, dans le dossier `deploy` du dépôt**, sauf indication contraire.

## Prérequis

- Un serveur Linux (VPS) avec 2 Go de mémoire au moins, 4 Go conseillés, et 10 Go de disque libre. Un hébergeur situé dans l'Union européenne simplifie le RGPD.
- Docker avec Compose ([installation officielle](https://docs.docker.com/engine/install/)), et git.
- Un nom de domaine dont l'enregistrement DNS `A` (et `AAAA` si le serveur a une adresse IPv6) pointe vers le serveur.
- Les ports 80 et 443 ouverts. Le port SSH est le seul autre à laisser ouvert.
- Une clé d'IA **propre au serveur**, avec un plafond mensuel fixé chez le fournisseur. Facultatif : sans clé, les audits se font sans IA.

## Installer

1. Récupérer le code :

   ```bash
   git clone https://github.com/ChristopheRibault/AllyTandem.git
   cd AllyTandem/deploy
   ```

2. Créer les réglages, puis y écrire le nom de domaine et la clé d'IA :

   ```bash
   cp .env.example .env
   chmod 600 .env
   nano .env
   ```

3. Créer la liste des invités, vide pour l'instant :

   ```bash
   cp invites.example invites
   ```

4. Construire l'image et démarrer :

   ```bash
   docker compose up --build --detach --wait
   ```

5. Ajouter un premier invité (voir plus bas), puis ouvrir `https://` suivi du nom de domaine. Le navigateur demande le nom et le mot de passe.

À vérifier avant d'inviter quelqu'un :

- le certificat est valide, et la page refuse de s'ouvrir sans mot de passe ;
- l'audit d'un vrai site va au bout ;
- l'audit de `http://localhost:3000` donne « Adresse refusée » ;
- une sauvegarde se restaure (voir [Restaurer](#restaurer)).

## Ajouter ou retirer un invité

Un mot de passe se génère, il ne se choisit pas : rien ne limite le nombre d'essais.

1. Générer un mot de passe, à transmettre à la personne par un moyen sûr :

   ```bash
   openssl rand -base64 24
   ```

2. Calculer son empreinte. La commande demande le mot de passe, qui n'apparaît donc pas dans l'historique :

   ```bash
   docker compose run --rm --no-deps proxy caddy hash-password
   ```

3. Ajouter une ligne au fichier `invites` : le nom, une espace, l'empreinte. Pour retirer quelqu'un, supprimer sa ligne.

4. Appliquer, sans interrompre un audit en cours :

   ```bash
   docker compose up --detach --force-recreate --no-deps proxy
   ```

Prévenir chaque invité : les captures des pages auditées sont conservées sur le serveur, et des extraits partent chez le fournisseur d'IA si l'option est cochée. Ne pas auditer de page qui affiche des données personnelles.

## Mettre à jour

Attendre qu'aucun audit ne tourne : un audit coupé est marqué « interrompu » et doit être relancé depuis le début.

1. **Sauvegarder d'abord.** Une base mise à jour ne peut plus être ouverte par l'ancienne version. Noter aussi la version en place :

   ```bash
   docker compose run --rm backup sauvegarder
   git rev-parse --short HEAD
   ```

2. Récupérer la nouvelle version et redémarrer :

   ```bash
   git pull --ff-only
   docker compose up --build --detach --wait
   ```

3. Supprimer les anciennes images, qui occupent plus d'un gigaoctet chacune :

   ```bash
   docker image prune --force
   ```

Pour **revenir à la version précédente** : `git checkout` suivi de la version notée, `docker compose build`, puis [restaurer](#restaurer) la sauvegarde faite à l'étape 1. Les audits faits depuis sont perdus. `git checkout main` avant la mise à jour suivante.

## Sauvegarder

Le service `backup` fait une archive chaque nuit à 2 h (temps universel) et garde les 14 plus récentes, celles lancées à la main comprises. Une archive contient la base, les preuves et les images, pas les journaux ni le cache de l'IA.

```bash
docker compose run --rm backup sauvegarder   # tout de suite
docker compose run --rm backup lister        # archives présentes
docker compose logs backup                   # dernières sauvegardes et échecs
```

**Rien ne prévient en cas d'échec** : vérifier la date de la dernière archive à chaque copie hors du serveur.

`docker compose down` garde les données et les sauvegardes. **Ne jamais ajouter `--volumes`** : cette option efface les deux.

Le fichier `.env` et la liste `invites` ne sont pas dans les archives, car ils contiennent des secrets. Les refaire en cas de perte du serveur.

## Copier les sauvegardes hors du serveur

Une archive restée sur le serveur ne protège ni d'une panne de disque, ni d'un piratage. Une machine de confiance vient la chercher ; le serveur n'a aucun accès à cette machine.

**Sur cette machine**, au moins une fois par semaine, en remplaçant `utilisateur@serveur` et le nom de l'archive :

```bash
ssh utilisateur@serveur 'cd AllyTandem/deploy && docker compose run --rm -T backup lister'

archive=allytandem-2026-12-16T020000Z.tar.gz
ssh utilisateur@serveur "cd AllyTandem/deploy && docker compose exec -T backup cat /backups/$archive" > "$archive"
tar -tzf "$archive" > /dev/null && echo "Archive complète"
```

Les archives contiennent les audits et les captures de tous les invités : les garder sur un disque chiffré, et supprimer les plus anciennes.

## Restaurer

La restauration refuse d'écraser des données : il faut d'abord supprimer le volume en service. **Cette suppression est définitive.**

1. Si l'application fonctionne encore, sauvegarder l'état actuel, puis choisir l'archive :

   ```bash
   docker compose run --rm backup sauvegarder
   docker compose run --rm backup lister
   ```

2. Arrêter, supprimer les données, restaurer, redémarrer :

   ```bash
   docker compose down
   docker volume rm allytandem_data
   docker compose run --rm backup restaurer allytandem-2026-12-16T020000Z.tar.gz
   docker compose up --detach --wait
   ```

Si la restauration est refusée, les données restent vides et l'archive intacte : recommencer avec une autre archive.

**Sur un nouveau serveur**, suivre d'abord [Installer](#installer), puis y envoyer l'archive depuis la machine qui la garde, avant l'étape 2 ci-dessus :

```bash
archive=allytandem-2026-12-16T020000Z.tar.gz
ssh utilisateur@serveur "cd AllyTandem/deploy && docker compose exec -T backup sh -c 'cat > /backups/$archive'" < "$archive"
```

## En cas de problème

```bash
docker compose ps              # état des trois services
docker compose logs app        # application
docker compose logs proxy      # certificat et accès
```

- **Pas de certificat** : vérifier que le domaine pointe vers le serveur et que les ports 80 et 443 sont ouverts.
- **Mot de passe toujours refusé** : vérifier la ligne dans `invites`, puis relancer le service `proxy` (voir [Ajouter ou retirer un invité](#ajouter-ou-retirer-un-invité)).
- **Journal d'un audit** : `docker compose exec app ls /data/logs`.

Réglages des services : [`deploy/compose.yaml`](../deploy/compose.yaml).
