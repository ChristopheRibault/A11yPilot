# Couverture : les 106 critères et leurs détecteurs

Ce que AllyTandem vérifie aujourd'hui pour chaque critère du RGAA 4.1.2, et avec quel détecteur : **47 critères sur 106** (38 par des contrôles automatiques, 4 par l'IA, 5 en comparant les pages d'un échantillon).

> **« Couvert » ne veut pas dire « vérifié en entier »**, encore moins « conforme ». Un détecteur examine souvent une partie seulement des tests d'un critère. Sans constat, l'outil affiche « aucun problème détecté » ; l'auditeur décide.

Comment lire les tableaux :

- **—** : aucun détecteur. Le critère reste « non évalué » et se vérifie à la main.
- ***(constats seuls)*** : le détecteur peut signaler un défaut, mais il ne suffit pas à couvrir le critère.
- Les intitulés sont abrégés : [le libellé officiel](https://accessibilite.numerique.gouv.fr/methode/criteres-et-tests/) fait foi.

Les critères de l'IA ne sont couverts que si un fournisseur est configuré ; ceux de `site-consistency`, que si l'audit porte sur plusieurs pages.

## Les détecteurs

| Détecteur | Type | Rôle |
|---|---|---|
| `axe` | Automatique | Règles d'axe-core, rattachées aux critères du RGAA |
| `html-checks` | Automatique | Contrôles maison : doctype, placeholder utilisé comme étiquette |
| `nu-html` | Automatique | Nu Html Checker, exécuté en local |
| `dom-inventory` | Automatique | Ne couvre aucun critère : propose « non applicable » quand la page n'a ni image (1.1 à 1.9), ni cadre (2.1, 2.2), ni média (4.1 à 4.7, 4.10, 4.11), ni tableau (thématique 5), ni lien (6), ni formulaire (11) |
| `keyboard` | Automatique, navigateur | Parcours de la page à la touche Tab |
| `skip-link` | Automatique, navigateur | Essai du lien d'évitement |
| `reflow` | Automatique, navigateur | Fenêtre réduite à 320 px |
| `focus-visible` | Automatique, navigateur | Captures avec et sans focus |
| `text-zoom` | Automatique, navigateur | Page agrandie à 200 % |
| `text-spacing` | Automatique, navigateur | Espacements de texte augmentés |
| `new-window` | Automatique, navigateur | Fenêtres ouvertes sans action |
| `orientation` | Automatique, navigateur | Passage du paysage au portrait |
| `autoplay` | Automatique, navigateur | Son lancé au chargement |
| `ai-image-alt` | IA | Pertinence des alternatives d'images |
| `ai-link` | IA | Intitulés de liens explicites |
| `ai-page-title` | IA | Pertinence du titre de page |
| `ai-field-label` | IA | Pertinence des étiquettes de champs |
| `site-consistency` | Échantillon | Comparaison des pages entre elles |

## 1. Images

| N° | Critère (abrégé) | Détecteurs | Ce qui est vérifié |
|---|---|---|---|
| 1.1 | Image informative : alternative textuelle présente | `axe` | Alternative présente sur les images, zones cliquables, boutons images, SVG et objets |
| 1.2 | Image de décoration ignorée par les technologies d’assistance | `axe` *(constats seuls)* | Image déclarée décorative mais encore exposée ; le reste est à vérifier à la main |
| 1.3 | Alternative d’une image informative pertinente | `ai-image-alt`, `axe` *(constats seuls)* | L’IA juge l’alternative d’après le nom de fichier, le lien et le texte voisin ; axe signale l’alternative qui répète le texte |
| 1.4 | Image CAPTCHA / image-test : l’alternative en identifie nature et fonction | — | À la main |
| 1.5 | CAPTCHA : solution d’accès alternatif présente | — | À la main |
| 1.6 | Image informative : description détaillée si nécessaire | — | À la main |
| 1.7 | Description détaillée pertinente | — | À la main |
| 1.8 | Image-texte remplacée par du texte stylé si possible | — | À la main |
| 1.9 | Légende d’image correctement reliée à l’image | — | À la main |

## 2. Cadres

| N° | Critère (abrégé) | Détecteurs | Ce qui est vérifié |
|---|---|---|---|
| 2.1 | Cadre (iframe) : titre de cadre présent | `axe` | Titre présent sur chaque cadre |
| 2.2 | Titre de cadre pertinent | `axe` | Deux cadres différents avec le même titre ; la pertinence du titre reste à juger |

## 3. Couleurs

| N° | Critère (abrégé) | Détecteurs | Ce qui est vérifié |
|---|---|---|---|
| 3.1 | Information non donnée uniquement par la couleur | — | À la main |
| 3.2 | Contraste texte / arrière-plan suffisant | `axe` | Contraste calculé ; fond en image ou en dégradé : à vérifier |
| 3.3 | Contraste des composants d’interface et graphiques informatifs | — | À la main |

## 4. Multimédia

| N° | Critère (abrégé) | Détecteurs | Ce qui est vérifié |
|---|---|---|---|
| 4.1 | Média temporel : transcription ou audiodescription si nécessaire | — | À la main |
| 4.2 | Transcription / audiodescription pertinente | — | À la main |
| 4.3 | Média synchronisé : sous-titres synchronisés si nécessaire | `axe` | Piste de sous-titres présente ; ni sa qualité ni sa synchronisation |
| 4.4 | Sous-titres pertinents | — | À la main |
| 4.5 | Audiodescription synchronisée si nécessaire | — | À la main |
| 4.6 | Audiodescription pertinente | — | À la main |
| 4.7 | Média temporel clairement identifiable | — | À la main |
| 4.8 | Média non temporel : alternative si nécessaire | — | À la main |
| 4.9 | Alternative du média non temporel pertinente | — | À la main |
| 4.10 | Son déclenché automatiquement contrôlable | `autoplay`, `axe` | Son lancé au chargement, par attribut ou par script |
| 4.11 | Média temporel contrôlable au clavier et au pointeur | — | À la main |
| 4.12 | Média non temporel contrôlable au clavier et au pointeur | — | À la main |
| 4.13 | Média compatible avec les technologies d’assistance | — | À la main |

## 5. Tableaux

| N° | Critère (abrégé) | Détecteurs | Ce qui est vérifié |
|---|---|---|---|
| 5.1 | Tableau de données complexe : résumé présent | — | À la main |
| 5.2 | Résumé de tableau pertinent | `axe` | Résumé identique au titre du tableau |
| 5.3 | Tableau de mise en forme : contenu linéarisé compréhensible | — | À la main |
| 5.4 | Titre de tableau correctement associé au tableau | `axe` | Titre simulé par une cellule au lieu d’un vrai titre de tableau |
| 5.5 | Titre de tableau pertinent | — | À la main |
| 5.6 | En-têtes de colonnes et de lignes correctement déclarés | `axe` | En-têtes de tableau vides |
| 5.7 | Technique appropriée pour associer cellules et en-têtes | `axe` | Liaison entre cellules et en-têtes (`scope`, `headers`) |
| 5.8 | Tableau de mise en forme sans éléments de tableau de données | — | À la main |

## 6. Liens

| N° | Critère (abrégé) | Détecteurs | Ce qui est vérifié |
|---|---|---|---|
| 6.1 | Lien explicite | `ai-link`, `axe` *(constats seuls)* | L’IA juge l’intitulé dans son contexte ; axe compare le nom accessible et le texte visible |
| 6.2 | Lien avec intitulé | `axe` | Lien sans intitulé |

## 7. Scripts

| N° | Critère (abrégé) | Détecteurs | Ce qui est vérifié |
|---|---|---|---|
| 7.1 | Script compatible avec les technologies d’assistance | `axe` | Rôles et attributs ARIA valides, composants nommés ; pas la restitution réelle |
| 7.2 | Alternative de script pertinente | — | À la main |
| 7.3 | Script contrôlable au clavier et au pointeur | `axe`, `keyboard` *(constats seuls)* | Zones défilantes et cadres atteignables ; éléments jamais atteints à Tab, focus retiré par un script |
| 7.4 | Changement de contexte : utilisateur averti ou en contrôle | — | À la main |
| 7.5 | Messages de statut restitués par les technologies d’assistance | — | À la main |

## 8. Éléments obligatoires

| N° | Critère (abrégé) | Détecteurs | Ce qui est vérifié |
|---|---|---|---|
| 8.1 | Type de document défini (doctype) | `html-checks` | Doctype absent, mal placé ou inhabituel |
| 8.2 | Code source valide | `axe`, `nu-html` | Validation du code de la page rendue ; identifiants en double |
| 8.3 | Langue par défaut présente | `axe` | Langue de la page présente |
| 8.4 | Code de langue par défaut pertinent | `axe` | Code de langue valide ; pas sa correspondance avec le texte |
| 8.5 | Titre de page présent | `axe` | Titre de page présent |
| 8.6 | Titre de page pertinent | `ai-page-title` | L’IA compare le titre à l’adresse, au nom du site et au plan des titres |
| 8.7 | Changements de langue indiqués dans le code | — | À la main |
| 8.8 | Code de langue des changements valide et pertinent | `axe` | Codes de langue valides dans le contenu |
| 8.9 | Balises non utilisées uniquement à des fins de présentation | — | À la main |
| 8.10 | Changements de sens de lecture signalés | — | À la main |

## 9. Structuration de l’information

| N° | Critère (abrégé) | Détecteurs | Ce qui est vérifié |
|---|---|---|---|
| 9.1 | Information structurée par des titres appropriés | `axe` | Niveaux de titres sautés, titres vides, titre principal, faux titres |
| 9.2 | Structure du document cohérente | `axe` | Zones principales présentes, uniques et bien placées |
| 9.3 | Listes correctement structurées | `axe` | Listes et listes de définitions bien construites |
| 9.4 | Citations correctement indiquées | — | À la main |

## 10. Présentation de l’information

| N° | Critère (abrégé) | Détecteurs | Ce qui est vérifié |
|---|---|---|---|
| 10.1 | Feuilles de styles utilisées pour la présentation | — | À la main |
| 10.2 | Contenu visible présent quand les CSS sont désactivées | — | À la main |
| 10.3 | Information compréhensible quand les CSS sont désactivées | — | À la main |
| 10.4 | Texte lisible à 200 % de taille de caractères | `axe`, `text-zoom` | Zoom bloqué ; texte coupé ou qui déborde à 200 % |
| 10.5 | Déclarations CSS de couleurs de fond et de police correctes | — | À la main |
| 10.6 | Liens non évidents visibles par rapport au texte environnant | `axe` | Liens distingués du texte autrement que par la couleur |
| 10.7 | Prise de focus visible | `focus-visible` | Captures avec et sans focus identiques ; élément invisible ou recouvert au focus |
| 10.8 | Contenus cachés ignorés par les technologies d’assistance (si c’est voulu) | `axe` | Contenu caché aux technologies d’assistance mais atteignable au clavier |
| 10.9 | Information non donnée uniquement par la forme, la taille ou la position | — | À la main |
| 10.10 | Information non donnée uniquement par la forme, la taille ou la position : mise en œuvre pertinente | — | À la main |
| 10.11 | Contenus sans défilement horizontal à 320 px (vertical à 256 px de haut) | `reflow` | Défilement horizontal à 320 px de large ; pas le cas des textes verticaux |
| 10.12 | Espacement du texte redéfinissable sans perte | `axe`, `text-spacing` | Texte coupé ou qui déborde quand les espacements augmentent |
| 10.13 | Contenus additionnels au survol/focus contrôlables | — | À la main |
| 10.14 | Contenus additionnels en CSS seul accessibles au clavier et au pointeur | — | À la main |

## 11. Formulaires

| N° | Critère (abrégé) | Détecteurs | Ce qui est vérifié |
|---|---|---|---|
| 11.1 | Champ de formulaire avec étiquette | `axe`, `html-checks` *(constats seuls)* | Champ sans étiquette ; champ étiqueté par son seul placeholder |
| 11.2 | Étiquette de champ pertinente | `ai-field-label`, `axe` *(constats seuls)* | L’IA juge l’étiquette dans son formulaire ; axe signale les étiquettes multiples |
| 11.3 | Étiquettes cohérentes pour des champs de même fonction | `site-consistency` | Étiquettes différentes pour des champs de même fonction |
| 11.4 | Étiquette et champ accolés | — | À la main |
| 11.5 | Champs de même nature regroupés si nécessaire | — | À la main |
| 11.6 | Regroupement de champs avec légende | — | À la main |
| 11.7 | Légende de regroupement pertinente | — | À la main |
| 11.8 | Items d’une liste de choix regroupés de façon pertinente | — | À la main |
| 11.9 | Intitulé de bouton pertinent | `axe` | Bouton sans intitulé ; la pertinence reste à juger |
| 11.10 | Contrôle de saisie utilisé de façon pertinente | — | À la main |
| 11.11 | Suggestions pour corriger les erreurs de saisie | — | À la main |
| 11.12 | Saisies à enjeu (données, finances, examen) : vérification, annulation ou confirmation | — | À la main |
| 11.13 | Finalité du champ déductible (remplissage automatique) | `axe` | Valeurs d’`autocomplete` valides |

## 12. Navigation

| N° | Critère (abrégé) | Détecteurs | Ce qui est vérifié |
|---|---|---|---|
| 12.1 | Au moins deux systèmes de navigation par ensemble de pages | `site-consistency` | Moins de deux systèmes parmi menu, recherche et plan du site |
| 12.2 | Menu et barres de navigation toujours à la même place | `site-consistency` | Menus absents, déplacés ou dans un autre ordre d’une page à l’autre |
| 12.3 | Page « plan du site » pertinente | — | À la main |
| 12.4 | Plan du site atteignable de manière identique | `site-consistency` | Accès au plan du site absent ou déplacé selon les pages |
| 12.5 | Moteur de recherche atteignable de manière identique | `site-consistency` | Accès à la recherche absent ou déplacé selon les pages |
| 12.6 | Zones de regroupement (en-tête, nav, contenu, pied…) atteignables ou évitables | — | À la main |
| 12.7 | Lien d’évitement ou d’accès rapide au contenu principal | `axe`, `skip-link` | Lien d’évitement présent, visible au focus et fonctionnel |
| 12.8 | Ordre de tabulation cohérent | `axe` | `tabindex` positifs ; l’ordre logique reste à juger |
| 12.9 | Pas de piège au clavier | `keyboard` | Piège au clavier, boucle de focus |
| 12.10 | Raccourcis clavier à touche unique contrôlables | — | À la main |
| 12.11 | Contenus additionnels atteignables au clavier | — | À la main |

## 13. Consultation

| N° | Critère (abrégé) | Détecteurs | Ce qui est vérifié |
|---|---|---|---|
| 13.1 | Limites de temps contrôlables par l’utilisateur | `axe` | Rafraîchissement ou redirection automatique de la page |
| 13.2 | Pas d’ouverture de nouvelle fenêtre sans action de l’utilisateur | `new-window` | Fenêtre ouverte au chargement ou à la prise de focus |
| 13.3 | Document bureautique en téléchargement : version accessible si nécessaire | — | À la main |
| 13.4 | Version accessible : même information | — | À la main |
| 13.5 | Contenu cryptique (art ASCII, émoticône…) : alternative | — | À la main |
| 13.6 | Alternative du contenu cryptique pertinente | — | À la main |
| 13.7 | Flashs et changements brusques de luminosité corrects | — | À la main |
| 13.8 | Contenu en mouvement ou clignotant contrôlable | `axe` | Éléments `blink` et `marquee` |
| 13.9 | Contenu consultable quelle que soit l’orientation de l’écran | `orientation`, `axe` *(constats seuls)* | Contenu masqué ou pivoté en portrait ou en paysage |
| 13.10 | Geste complexe : alternative en geste simple | — | À la main |
| 13.11 | Action au pointeur sur un point unique annulable | — | À la main |
| 13.12 | Mouvement de l’appareil : alternative disponible | — | À la main |

## Tenir ce document à jour

Un test (`packages/core/src/engine/coverage-doc.test.ts`) compare ces tableaux et celui du [README](../README.md) aux critères que les détecteurs déclarent : il échoue tant qu'un détecteur ajouté ou modifié n'y figure pas. Les pistes pour les critères non couverts sont dans [la matrice des outils](rgaa-tools-matrix.md).
