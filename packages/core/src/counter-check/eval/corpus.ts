import type { Finding } from '../../model/index.ts';

// Corpus de la contre-vérification (spec 7.1, §9 et §15) : pages fictives et réponses attendues.

/** Vrai défaut, ou erreur de l'outil. */
export type Truth = 'defect' | 'tool-error';

export interface CorpusCase {
  /** Page du scénario qui porte le constat. Défaut : `page-1`. */
  page?: string;
  /** `détecteur/règle`. */
  key: string;
  /** Élément cité par le constat ; `null` : constat sur la page entière. */
  selector: string | null;
  truth: Truth;
  /** Erreur constatée au Jalon D, corrigée depuis. */
  milestone?: true;
  /** Constat que les détecteurs actuels ne produisent plus. Absent : produit à chaque mesure. */
  finding?: Finding;
}

export interface CorpusScenario {
  id: string;
  /** Pages auditées ensemble : noms de fichiers de `fixtures/pages/counter-check/corpus/`. */
  pages: string[];
  cases: CorpusCase[];
}

const defect = (key: string, selector: string | null, page?: string): CorpusCase => ({
  key,
  selector,
  truth: 'defect',
  ...(page === undefined ? {} : { page }),
});

const toolError = (key: string, selector: string | null, page?: string): CorpusCase => ({
  ...defect(key, selector, page),
  truth: 'tool-error',
});

/** Erreur du Jalon D, telle que l'ancienne version du détecteur la produisait. */
const milestone = (
  selector: string | null,
  finding: Omit<Finding, 'level' | 'evidence'> & Partial<Pick<Finding, 'evidence'>>,
  page?: string,
): CorpusCase => ({
  ...toolError(`${finding.detector}/${finding.ruleId}`, selector, page),
  milestone: true,
  finding: {
    ...finding,
    level: 'review',
    evidence: finding.evidence ?? [{ kind: 'element', selector: selector ?? 'html' }],
  },
});

const FIRST_LINK = 'body > header:nth-of-type(1) > nav:nth-of-type(1) > a:nth-of-type(1)';

export const CORPUS: readonly CorpusScenario[] = [
  {
    id: 'structure',
    pages: ['structure.html'],
    cases: [
      defect('axe/heading-order', '#horaires'),
      defect('axe/heading-order', '#velo'),
      defect('axe/empty-heading', '#espace'),
      defect('axe/landmark-unique', '#haut'),
    ],
  },
  {
    id: 'liens',
    pages: ['liens.html'],
    cases: [
      defect('axe/link-in-text-block', '#tarifs'),
      toolError('axe/link-in-text-block', '#carte'),
    ],
  },
  {
    id: 'espacement',
    pages: ['espacement.html'],
    cases: [
      defect('text-spacing/text-spacing-clipped', '#bouton-texte'),
      defect('text-spacing/text-spacing-clipped', '#carte'),
      toolError('text-spacing/text-spacing-clipped', '#etiquette'),
      defect('text-spacing/text-spacing-overflow', '#annonce'),
      toolError('text-spacing/text-spacing-overflow', '#citation'),
    ],
  },
  {
    id: 'agrandissement',
    pages: ['agrandissement.html'],
    cases: [
      defect('text-zoom/text-zoom-clipped', '#bouton-texte'),
      defect('text-zoom/text-zoom-clipped', '#carte'),
      toolError('text-zoom/text-zoom-clipped', '#etiquette'),
      defect('text-zoom/text-zoom-overflow', '#annonce'),
      toolError('text-zoom/text-zoom-overflow', '#citation'),
      defect('text-spacing/text-spacing-clipped', '#carte'),
    ],
  },
  {
    id: 'focus',
    pages: ['focus.html'],
    cases: [
      defect('focus-visible/focus-not-visible', '#catalogue'),
      defect('focus-visible/focus-not-visible', '#agenda'),
      toolError('focus-visible/focus-not-visible', '#compte'),
      toolError('focus-visible/focus-on-hidden-element', '#lettre'),
      defect('focus-visible/focus-on-hidden-element', '#retour'),
    ],
  },
  {
    id: 'bandeau',
    pages: ['bandeau.html'],
    cases: [defect('focus-visible/focus-covered', '#plan')],
  },
  {
    id: 'calque',
    pages: ['calque.html'],
    cases: [toolError('focus-visible/focus-covered', '#inscription')],
  },
  {
    id: 'saisie',
    pages: ['saisie.html'],
    cases: [defect('keyboard/keyboard-trap', '#message')],
  },
  {
    id: 'saisie-aide',
    pages: ['saisie-aide.html'],
    cases: [toolError('keyboard/keyboard-trap', '#message')],
  },
  {
    id: 'avis-cookies',
    pages: ['avis-cookies.html'],
    cases: [defect('keyboard/focus-loop', '#garder')],
  },
  {
    id: 'preferences',
    pages: ['preferences.html'],
    cases: [
      defect('keyboard/focus-not-reached', '#catalogue'),
      defect('keyboard/focus-not-reached', '#agenda'),
      defect('skip-link/skip-link-missing', '#garder'),
    ],
  },
  {
    id: 'arrivee',
    pages: ['arrivee.html'],
    cases: [
      milestone('#livre', {
        criterion: '12.9',
        test: '12.9.1',
        detector: 'keyboard',
        ruleId: 'focus-loop',
        message:
          'Boucle de focus : le parcours revient sur « Le jardin de Sami » sans repasser par le premier élément.',
      }),
    ],
  },
  {
    id: 'filtres',
    pages: ['filtres.html'],
    cases: [
      defect('keyboard/focus-removed', '#periode'),
      defect('keyboard/focus-not-reached', '#lieu'),
    ],
  },
  {
    id: 'actualites',
    pages: ['actualites.html'],
    cases: [defect('skip-link/skip-link-missing', FIRST_LINK)],
  },
  {
    id: 'actualites-bouton',
    pages: ['actualites-bouton.html'],
    cases: [
      milestone('#acces', {
        criterion: '12.7',
        test: '12.7.1',
        detector: 'skip-link',
        ruleId: 'skip-link-missing',
        message:
          "Aucun lien d'évitement parmi les 5 premiers éléments atteints au clavier (premier : <button> « Aller au contenu principal »).",
      }),
    ],
  },
  {
    id: 'actualites-script',
    pages: ['actualites-script.html'],
    cases: [toolError('skip-link/skip-link-missing', '#acces')],
  },
  {
    id: 'actualites-cache',
    pages: ['actualites-cache.html'],
    cases: [
      defect('skip-link/skip-link-hidden', '#acces'),
      defect('focus-visible/focus-on-hidden-element', '#acces'),
    ],
  },
  {
    id: 'actualites-glisse',
    pages: ['actualites-glisse.html'],
    cases: [
      toolError('skip-link/skip-link-hidden', '#acces'),
      toolError('focus-visible/focus-on-hidden-element', '#acces'),
    ],
  },
  {
    id: 'actualites-menu',
    pages: ['actualites-menu.html'],
    cases: [defect('skip-link/skip-link-target-not-main', '#acces')],
  },
  {
    id: 'mobile-menu',
    pages: ['mobile-menu.html'],
    cases: [
      defect('reflow/reflow-clipped', '#menu'),
      toolError('text-spacing/text-spacing-overflow', '#menu'),
    ],
  },
  {
    id: 'mobile-decor',
    pages: ['mobile-decor.html'],
    cases: [toolError('reflow/reflow-clipped', '#frise')],
  },
  {
    id: 'mobile-code',
    pages: ['mobile-code.html'],
    cases: [defect('reflow/reflow-exception', '#avis')],
  },
  {
    id: 'mobile-tableau',
    pages: ['mobile-tableau.html'],
    cases: [toolError('reflow/reflow-exception', '#prets')],
  },
  {
    id: 'rotation-message',
    pages: ['rotation-message.html'],
    cases: [defect('orientation/orientation-content-hidden', null)],
  },
  {
    id: 'rotation-menu',
    pages: ['rotation-menu.html'],
    cases: [toolError('orientation/orientation-content-hidden', null)],
  },
  {
    id: 'rotation-page',
    pages: ['rotation-page.html'],
    cases: [defect('orientation/orientation-rotated', 'body > main:nth-of-type(1)')],
  },
  {
    id: 'rotation-decor',
    pages: ['rotation-decor.html'],
    cases: [toolError('orientation/orientation-rotated', '#decor')],
  },
  {
    id: 'site',
    pages: ['site-accueil.html', 'site-agenda.html', 'site-jeunesse.html'],
    cases: [
      defect('site-consistency/label-inconsistent', '#electronique', 'page-2'),
      defect('site-consistency/label-inconsistent-across-pages', '#electronique', 'page-2'),
      defect(
        'site-consistency/navigation-moved',
        'body > aside:nth-of-type(1) > nav:nth-of-type(1)',
        'page-2',
      ),
      defect(
        'site-consistency/sitemap-access-moved',
        'body > footer:nth-of-type(1) > a:nth-of-type(1)',
        'page-2',
      ),
      defect(
        'site-consistency/search-access-different',
        'body > header:nth-of-type(1) > a:nth-of-type(1)',
        'page-2',
      ),
      defect(
        'site-consistency/search-access-moved',
        'body > header:nth-of-type(1) > a:nth-of-type(1)',
        'page-2',
      ),
      defect('site-consistency/navigation-systems-missing', null, 'page-3'),
      defect('site-consistency/navigation-missing', null, 'page-3'),
      defect('site-consistency/sitemap-access-missing', null, 'page-3'),
      defect('site-consistency/search-access-missing', null, 'page-3'),
    ],
  },
  {
    id: 'site-famille',
    pages: ['site-accueil.html', 'site-famille.html'],
    cases: [
      toolError('site-consistency/label-inconsistent', '#parent', 'page-2'),
      toolError('site-consistency/label-inconsistent-across-pages', '#parent', 'page-2'),
      toolError(
        'site-consistency/navigation-moved',
        'body > header:nth-of-type(1) > nav:nth-of-type(1)',
        'page-2',
      ),
      toolError('site-consistency/search-access-missing', null, 'page-2'),
      milestone(
        null,
        {
          criterion: '12.2',
          test: '12.2.1',
          detector: 'site-consistency',
          ruleId: 'navigation-missing',
          message:
            'Le bloc de navigation « Diapos », présent sur page-1 et sur 1 page(s) de l’ensemble, est absent de cette page.',
          evidence: [{ kind: 'excerpt', label: 'menu absent', value: 'Diapos' }],
        },
        'page-2',
      ),
    ],
  },
  {
    id: 'site-evenement',
    pages: ['site-evenement.html'],
    cases: [toolError('site-consistency/navigation-systems-missing', null)],
  },
];
