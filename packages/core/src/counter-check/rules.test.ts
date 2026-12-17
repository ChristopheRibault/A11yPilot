import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  COUNTER_CHECK_EXCLUDED,
  COUNTER_CHECK_RULES,
  TEXT_DOSSIERS,
  counterCheckRuleOf,
} from './rules.ts';

// Règles contre-vérifiées ou écartées (spec 7.1, §2 et §4).

/** Dossier attendu de chaque règle (spec, §4.1 et §4.2). */
const EXPECTED = {
  'axe/heading-order': 'headings',
  'axe/empty-heading': 'headings',
  'axe/landmark-unique': 'landmarks',
  'axe/link-in-text-block': 'surroundings',
  'text-spacing/text-spacing-clipped': 'text-spacing',
  'text-spacing/text-spacing-overflow': 'text-spacing',
  'text-zoom/text-zoom-clipped': 'text-zoom',
  'text-zoom/text-zoom-overflow': 'text-zoom',
  'focus-visible/focus-not-visible': 'focus',
  'focus-visible/focus-covered': 'focus',
  'focus-visible/focus-on-hidden-element': 'focus',
  'keyboard/keyboard-trap': 'keyboard-walk',
  'keyboard/focus-loop': 'keyboard-walk',
  'keyboard/focus-not-reached': 'keyboard-walk',
  'keyboard/focus-removed': 'keyboard-walk',
  'skip-link/skip-link-missing': 'first-tabs',
  'skip-link/skip-link-hidden': 'first-tabs',
  'skip-link/skip-link-target-not-main': 'first-tabs',
  'reflow/reflow-clipped': 'reflow',
  'reflow/reflow-exception': 'reflow',
  'orientation/orientation-content-hidden': 'orientation',
  'orientation/orientation-rotated': 'orientation',
  // Comparaison des pages (lot 2, spec §15.1).
  'site-consistency/label-inconsistent': 'fields',
  'site-consistency/label-inconsistent-across-pages': 'two-pages',
  'site-consistency/navigation-systems-missing': 'page-ends',
  'site-consistency/navigation-moved': 'two-pages',
  'site-consistency/navigation-missing': 'two-pages',
  'site-consistency/sitemap-access-missing': 'two-pages',
  'site-consistency/sitemap-access-different': 'two-pages',
  'site-consistency/sitemap-access-moved': 'two-pages',
  'site-consistency/search-access-missing': 'two-pages',
  'site-consistency/search-access-different': 'two-pages',
  'site-consistency/search-access-moved': 'two-pages',
};

/** Règles écartées nommées par la spec (§4.3 et §15.1). */
const EXCLUDED = [
  'axe/color-contrast',
  'axe/video-caption',
  'skip-link/skip-button',
  'skip-link/skip-button-not-functional',
  'skip-link/skip-button-not-checked',
  'autoplay/autoplay-sound',
  'autoplay/autoplay-sound-script',
  'new-window/new-window-on-focus',
  'html-checks/doctype-unknown',
  'site-consistency/navigation-order-changed',
  'site-consistency/sitemap-access-order',
  'site-consistency/search-access-order',
];

const review = (key: string) => {
  const [detector = '', ruleId = ''] = key.split('/');
  return { detector, ruleId, level: 'review' as const };
};

describe('règles contre-vérifiées', () => {
  it('chaque règle de la spec a son dossier, aucune autre', () => {
    const dossiers = Object.entries(COUNTER_CHECK_RULES).map(([key, rule]) => [key, rule.dossier]);
    expect(Object.fromEntries(dossiers)).toEqual(EXPECTED);
  });

  it('consigne propre à chaque règle : ce qui confirme, ce qui contredit', () => {
    const guides = Object.values(COUNTER_CHECK_RULES).map(({ guide }) => guide);
    expect(guides.length).toBeGreaterThan(0);
    for (const guide of guides) {
      expect(guide).toContain('`confirme`');
      expect(guide).toContain('`erreur_probable`');
    }
  });

  it('sans capture : titres et régions seulement', () => {
    const textOnly = Object.entries(COUNTER_CHECK_RULES)
      .filter(([, { dossier }]) => TEXT_DOSSIERS.has(dossier))
      .map(([key]) => key);
    expect(textOnly).toEqual(['axe/heading-order', 'axe/empty-heading', 'axe/landmark-unique']);
  });

  it.each(Object.keys(EXPECTED))('%s : constat à vérifier retenu', (key) => {
    expect(counterCheckRuleOf(review(key))).toBe(COUNTER_CHECK_RULES[key]);
  });
});

describe('constats sans avis', () => {
  it.each(EXCLUDED)('%s : écartée, avec sa raison', (key) => {
    expect(COUNTER_CHECK_EXCLUDED[key]?.length).toBeGreaterThan(20);
    expect(counterCheckRuleOf(review(key))).toBeNull();
  });

  it('constat certain : jamais contre-vérifié', () => {
    const finding = { detector: 'keyboard', ruleId: 'keyboard-trap', level: 'certain' as const };
    expect(counterCheckRuleOf(finding)).toBeNull();
  });

  it('constat de l’IA : jamais rejugé par l’IA', () => {
    const finding = { detector: 'ai-link', ruleId: 'ai-link-not-explicit' };
    expect(counterCheckRuleOf({ ...finding, level: 'ai' })).toBeNull();
    expect(counterCheckRuleOf({ ...finding, level: 'review' })).toBeNull();
  });

  it('autre règle d’axe : pas d’avis', () => {
    expect(counterCheckRuleOf(review('axe/aria-allowed-attr'))).toBeNull();
  });
});

describe('aucune règle maison oubliée (spec 7.1, §4.3)', () => {
  it('règles qui comparent les pages : un dossier ou une raison d’être écartées', () => {
    const file = new URL('../detectors/sample/site-consistency/analyze.ts', import.meta.url);
    const source = readFileSync(fileURLToPath(file), 'utf8');
    const found = (pattern: RegExp) => [...source.matchAll(pattern)].map(([, name = '']) => name);
    const families = found(/rule: '([a-z-]+)'/g);
    // `finding(1, 'missing', …)` complète le nom de chaque famille d'accès.
    const suffixes = found(/finding\(\s*\d,\s*'([a-z]+)'/g);
    const rules = [
      ...found(/'((?:label|navigation)-[a-z-]+)'/g),
      ...families.flatMap((family) => suffixes.map((suffix) => `${family}-${suffix}`)),
    ].map((rule) => `site-consistency/${rule}`);
    expect(rules).toHaveLength(14);
    const known = { ...COUNTER_CHECK_RULES, ...COUNTER_CHECK_EXCLUDED };
    expect(rules.filter((rule) => !(rule in known))).toEqual([]);
  });

  /** Règles écrites en toutes lettres dans les détecteurs de page, hors axe, IA et tests. */
  const houseRules = () => {
    const root = fileURLToPath(new URL('../detectors/', import.meta.url));
    const rules = new Set<string>();
    for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      if (!/^(static|dynamic)\/.*\.ts$/.test(file) || /\.test\.ts$|\/axe\//.test(file)) continue;
      const source = readFileSync(`${root}${file}`, 'utf8');
      for (const [, rule = ''] of source.matchAll(
        /'((?:focus|keyboard|skip|reflow|orientation|autoplay|new-window|doctype)-[a-z-]+)'/g,
      ))
        rules.add(rule);
    }
    return rules;
  };
  /** Textes qui ne sont pas des règles : identifiants de détecteurs, et règles toujours « certaines ». */
  const NOT_REVIEW = new Set([
    'focus-visible',
    'skip-link',
    'doctype-missing',
    'doctype-misplaced',
    'new-window-on-load',
    'reflow-horizontal-scroll',
    'skip-link-target-missing',
    'skip-link-not-functional',
  ]);

  it('chaque règle « à vérifier » a un dossier ou une raison d’être écartée', () => {
    const known = new Set(
      [...Object.keys(COUNTER_CHECK_RULES), ...Object.keys(COUNTER_CHECK_EXCLUDED)].map(
        (key) => key.split('/')[1] ?? '',
      ),
    );
    const rules = houseRules();
    expect(rules.size).toBeGreaterThan(15);
    const forgotten = [...rules].filter((rule) => !known.has(rule) && !NOT_REVIEW.has(rule));
    expect(forgotten).toEqual([]);
  });
});
