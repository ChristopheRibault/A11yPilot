import type { Finding } from '../model/index.ts';

// Règles contre-vérifiées et règles écartées (spec 7.1, §4).

/** Façon de constituer le dossier d'une règle. */
export type DossierKind =
  | 'headings'
  | 'landmarks'
  | 'surroundings'
  | 'text-spacing'
  | 'text-zoom'
  | 'focus'
  | 'keyboard-walk'
  | 'first-tabs'
  | 'reflow'
  | 'orientation'
  // Comparaison des pages (lot 2, spec §15).
  | 'fields'
  | 'page-ends'
  | 'two-pages';

export interface CounterCheckRule {
  dossier: DossierKind;
  /** Ce qui confirme le défaut et ce qui montre une erreur de l'outil, pour cette règle. */
  guide: string;
}

/** Dossiers sans image : les seuls constitués sans l'option d'envoi de captures. */
export const TEXT_DOSSIERS: ReadonlySet<DossierKind> = new Set(['headings', 'landmarks']);

const TEXT_FIT = {
  clipped:
    "Deux images par constat : l'élément avant, puis après la transformation. `confirme` : après la transformation, des lettres ou des mots sont coupés ou ont disparu. `erreur_probable` : tout le texte présent avant se lit encore en entier après, et seul un espace vide ou un décor est rogné.",
  overflow:
    "Deux images par constat : l'élément avant, puis après la transformation. `confirme` : après la transformation, le texte en recouvre un autre, est recouvert, ou devient difficile à lire. `erreur_probable` : le texte sort un peu de sa boîte, mais il se lit en entier et ne touche aucun autre contenu.",
};

const FIRST_TABS =
  'Une image de la fenêtre après chacun des premiers appuis sur Tab ; `reached` donne les éléments atteints.';

const WALK =
  '`reached` donne les éléments atteints avec Tab, dans l’ordre ; `end` dit comment le parcours s’est terminé ; `expectedCount` est le nombre d’éléments attendus ; `reachedAt` est le rang auquel l’élément du constat a été atteint (`null` : jamais).';

const TWO_PAGES =
  "Deux images par constat : la fenêtre entière de cette page, puis celle de la page comparée. L'élément est entouré en magenta (trait ajouté par l'outil) là où il a été retrouvé.";

const ACCESS = {
  missing: (name: string, forms: string) =>
    `${TWO_PAGES} \`confirme\` : la page comparée propose ${name} et cette page n'en montre aucun. \`erreur_probable\` : cette page montre clairement ${name}, sous une forme que l'outil n'a pas reconnue (${forms}).`,
  different: (name: string) =>
    `${TWO_PAGES} \`confirme\` : ${name} ne se présente pas de la même façon sur les deux pages (champ sur l'une, lien ou bouton sur l'autre). \`erreur_probable\` : les deux pages montrent le même accès, sous la même forme.`,
  moved: (name: string) =>
    `${TWO_PAGES} \`confirme\` : ${name} a changé de zone ou de place relative par rapport aux autres blocs. \`erreur_probable\` : il est au même endroit parmi les mêmes blocs, seul un léger décalage ou une différence de largeur a été mesuré.`,
};
const SITEMAP = {
  name: "l'accès au plan du site",
  forms: 'autre intitulé, icône',
};
const SEARCH = {
  name: "l'accès au moteur de recherche",
  forms: 'champ au libellé inhabituel, bouton en forme de loupe',
};

/** `détecteur/règle` → dossier et consigne. */
export const COUNTER_CHECK_RULES: Readonly<Record<string, CounterCheckRule>> = {
  'axe/heading-order': {
    dossier: 'headings',
    guide:
      "`headings` est le plan des titres visibles, dans l'ordre de la page ; `rank` y situe le titre du constat. `confirme` : le titre saute un niveau par rapport au titre précédent, et ce saut rend le plan incohérent. `erreur_probable` : il n'y a aucun saut de niveau dans le plan fourni.",
  },
  'axe/empty-heading': {
    dossier: 'headings',
    guide:
      "`headings` est le plan des titres visibles ; `rank` y situe le titre du constat. `confirme` : le titre n'a aucun texte. `erreur_probable` : le titre a un texte.",
  },
  'axe/landmark-unique': {
    dossier: 'landmarks',
    guide:
      "`landmarks` donne les régions de la page ; `rank` y situe celle du constat. `confirme` : une autre région a le même rôle et le même nom, et leurs contenus diffèrent : rien ne permet de les distinguer. `erreur_probable` : aucune autre région n'a à la fois le même rôle et le même nom.",
  },
  'axe/link-in-text-block': {
    dossier: 'surroundings',
    guide:
      "L'image montre le bloc de texte, le lien est entouré en magenta (trait ajouté par l'outil). `confirme` : seule la couleur distingue le lien du texte voisin. `erreur_probable` : le lien se distingue autrement (souligné, gras, icône, encadré), ou aucun texte ordinaire ne l'entoure.",
  },
  'text-spacing/text-spacing-clipped': { dossier: 'text-spacing', guide: TEXT_FIT.clipped },
  'text-spacing/text-spacing-overflow': { dossier: 'text-spacing', guide: TEXT_FIT.overflow },
  'text-zoom/text-zoom-clipped': { dossier: 'text-zoom', guide: TEXT_FIT.clipped },
  'text-zoom/text-zoom-overflow': { dossier: 'text-zoom', guide: TEXT_FIT.overflow },
  'focus-visible/focus-not-visible': {
    dossier: 'focus',
    guide:
      "Images : l'élément sans le focus, avec le focus, puis la fenêtre entière avec le focus. `confirme` : aucune différence entre l'image sans et l'image avec le focus, et rien dans la fenêtre n'indique où est le focus. `erreur_probable` : un contour, un fond ou un autre changement apparaît avec le focus.",
  },
  'focus-visible/focus-covered': {
    dossier: 'focus',
    guide:
      "Images : l'élément sans le focus, avec le focus, puis la fenêtre entière avec le focus. `confirme` : un bandeau ou une barre fixe cache l'élément quand il a le focus. `erreur_probable` : l'élément et son indicateur de focus se voient entièrement, rien ne les recouvre.",
  },
  'focus-visible/focus-on-hidden-element': {
    dossier: 'focus',
    guide:
      "L'élément a le focus. `confirme` : la fenêtre ne montre ni l'élément ni aucun indicateur de focus. `erreur_probable` : l'élément, ou un composant visible qui le représente, montre clairement le focus.",
  },
  'keyboard/keyboard-trap': {
    dossier: 'keyboard-walk',
    guide: `${WALK} \`confirme\` : le parcours s'arrête sur l'élément et rien dans la fenêtre n'explique comment en sortir. \`erreur_probable\` : le parcours fait un tour complet, ou la fenêtre montre une explication claire de la touche à utiliser.`,
  },
  'keyboard/focus-loop': {
    dossier: 'keyboard-walk',
    guide: `${WALK} \`confirme\` : le parcours tourne entre quelques éléments alors que d'autres restent à atteindre. \`erreur_probable\` : le parcours fait un tour complet et atteint les éléments attendus.`,
  },
  'keyboard/focus-not-reached': {
    dossier: 'keyboard-walk',
    guide: `${WALK} L'image montre l'élément, entouré en magenta (trait ajouté par l'outil). \`confirme\` : l'élément est visible, sert à agir, et n'a jamais été atteint. \`erreur_probable\` : l'élément a été atteint, ou fait partie d'un groupe (onglets, menu, boutons radio) dont un membre a été atteint et qui se parcourt avec les flèches.`,
  },
  'keyboard/focus-removed': {
    dossier: 'keyboard-walk',
    guide: `${WALK} \`confirme\` : l'élément n'est jamais resté l'élément atteint. \`erreur_probable\` : l'élément figure parmi les éléments atteints.`,
  },
  'skip-link/skip-link-missing': {
    dossier: 'first-tabs',
    guide: `${FIRST_TABS} \`confirme\` : aucun de ces éléments ne mène au contenu principal. \`erreur_probable\` : l'un d'eux, lien ou bouton, annonce clairement un accès direct au contenu.`,
  },
  'skip-link/skip-link-hidden': {
    dossier: 'first-tabs',
    guide: `${FIRST_TABS} \`confirme\` : quand l'accès rapide a le focus, la fenêtre ne le montre pas. \`erreur_probable\` : son intitulé se lit dans la fenêtre à ce moment-là.`,
  },
  'skip-link/skip-link-target-not-main': {
    dossier: 'first-tabs',
    guide: `${FIRST_TABS} \`confirme\` : l'accès rapide mène ailleurs qu'au contenu principal. \`erreur_probable\` : son intitulé annonce une autre destination utile (menu, recherche), et un autre accès mène au contenu principal.`,
  },
  'reflow/reflow-clipped': {
    dossier: 'reflow',
    guide:
      "La page est affichée sur 320 px de large ; l'élément est entouré en magenta (trait ajouté par l'outil). `confirme` : un texte ou une commande est coupé au bord de la fenêtre. `erreur_probable` : seul un décor ou un espace vide dépasse, tout le contenu utile se lit.",
  },
  'reflow/reflow-exception': {
    dossier: 'reflow',
    guide:
      "La page est affichée sur 320 px de large ; l'élément est entouré en magenta (trait ajouté par l'outil). Le RGAA admet le défilement horizontal des contenus qui ont besoin de deux dimensions : carte, schéma, vidéo, tableau de données. `confirme` : l'élément est un contenu ordinaire (texte, photo, mise en page) qui pourrait tenir sur 320 px. `erreur_probable` : l'élément est clairement un contenu qui a besoin de deux dimensions.",
  },
  'orientation/orientation-content-hidden': {
    dossier: 'orientation',
    guide:
      'Deux images : la page en paysage, puis en portrait. `confirme` : dans une orientation, le contenu est remplacé par un message ou a disparu. `erreur_probable` : le même contenu est proposé dans les deux orientations, seule sa disposition change (menu replié, défilement plus long).',
  },
  'orientation/orientation-rotated': {
    dossier: 'orientation',
    guide:
      "Deux images : la page en paysage, puis en portrait. `confirme` : dans une orientation, la page s'affiche de travers. `erreur_probable` : le contenu est droit dans les deux orientations, et seul un décor est pivoté.",
  },
  'site-consistency/label-inconsistent': {
    dossier: 'fields',
    guide:
      "Une image par champ, entouré en magenta (trait ajouté par l'outil) ; `labels` donne les étiquettes. `confirme` : les champs demandent la même information, sous des étiquettes différentes. `erreur_probable` : les champs demandent des informations différentes (par exemple l'adresse de deux personnes), leurs étiquettes doivent donc différer.",
  },
  'site-consistency/label-inconsistent-across-pages': {
    dossier: 'two-pages',
    guide: `${TWO_PAGES} \`labels\` donne les deux étiquettes. \`confirme\` : les deux champs demandent la même information, sous des étiquettes différentes. \`erreur_probable\` : ils demandent des informations différentes (par exemple l'adresse de personnes différentes), leurs étiquettes doivent donc différer.`,
  },
  'site-consistency/navigation-systems-missing': {
    dossier: 'page-ends',
    guide:
      'Deux images : le haut, puis le bas de la page. Il faut au moins deux systèmes de navigation parmi : menu de navigation, moteur de recherche, plan du site. `confirme` : la page en montre moins de deux. `erreur_probable` : la page en montre clairement deux ou plus, même si l’outil n’a pas reconnu leur code.',
  },
  'site-consistency/navigation-moved': {
    dossier: 'two-pages',
    guide: ACCESS.moved('le bloc de navigation'),
  },
  'site-consistency/navigation-missing': {
    dossier: 'two-pages',
    guide: `${TWO_PAGES} \`confirme\` : le bloc entouré sur la page comparée est un menu du site, et cette page ne le montre pas. \`erreur_probable\` : cette page montre le même menu, ou le bloc entouré n'est pas un menu du site (commandes d'un diaporama, pagination).`,
  },
  'site-consistency/sitemap-access-missing': {
    dossier: 'two-pages',
    guide: ACCESS.missing(SITEMAP.name, SITEMAP.forms),
  },
  'site-consistency/sitemap-access-different': {
    dossier: 'two-pages',
    guide: ACCESS.different(SITEMAP.name),
  },
  'site-consistency/sitemap-access-moved': {
    dossier: 'two-pages',
    guide: ACCESS.moved(SITEMAP.name),
  },
  'site-consistency/search-access-missing': {
    dossier: 'two-pages',
    guide: ACCESS.missing(SEARCH.name, SEARCH.forms),
  },
  'site-consistency/search-access-different': {
    dossier: 'two-pages',
    guide: ACCESS.different(SEARCH.name),
  },
  'site-consistency/search-access-moved': {
    dossier: 'two-pages',
    guide: ACCESS.moved(SEARCH.name),
  },
};

const SAME_AS_FINDING = "Une image n'apprend rien de plus que le constat lui-même.";
const SOURCE_ORDER =
  "L'ordre dans le code source ne se voit pas sur une image : l'avis serait trompeur.";
const INTERPRETATION =
  "Accepter ou non un bouton comme lien d'évitement est une interprétation du RGAA : elle revient à l'auditeur.";

/** `détecteur/règle` → raison de l'absence d'avis. Les autres règles d'axe n'ont pas d'avis non plus. */
export const COUNTER_CHECK_EXCLUDED: Readonly<Record<string, string>> = {
  'axe/color-contrast':
    "Le RGAA fixe un seuil chiffré, qu'un modèle ne sait pas mesurer à l'œil : l'avis serait trompeur.",
  'axe/video-caption': SAME_AS_FINDING,
  'skip-link/skip-button': INTERPRETATION,
  'skip-link/skip-button-not-functional': INTERPRETATION,
  'skip-link/skip-button-not-checked': INTERPRETATION,
  'autoplay/autoplay-sound': SAME_AS_FINDING,
  'autoplay/autoplay-sound-script': SAME_AS_FINDING,
  'new-window/new-window-on-focus': SAME_AS_FINDING,
  'html-checks/doctype-unknown': SAME_AS_FINDING,
  'site-consistency/navigation-order-changed': SOURCE_ORDER,
  'site-consistency/sitemap-access-order': SOURCE_ORDER,
  'site-consistency/search-access-order': SOURCE_ORDER,
};

/** Règle de contre-vérification d'un constat ; `null` : pas d'avis pour ce constat. */
export function counterCheckRuleOf({
  detector,
  ruleId,
  level,
}: Pick<Finding, 'detector' | 'ruleId' | 'level'>): CounterCheckRule | null {
  return level === 'review' ? (COUNTER_CHECK_RULES[`${detector}/${ruleId}`] ?? null) : null;
}
