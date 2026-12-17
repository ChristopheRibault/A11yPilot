import { describe, expect, it } from 'vitest';
import type { Finding } from '../../../model/index.ts';
import { findingsOf } from './analyze-test-helpers.fixture.ts';
import { analyzeSiteConsistency } from './analyze.ts';
import { comparedPageOf } from './compared-page.ts';
import { access, box, features, field, nav, pageData } from './site-features.fixture.ts';

// Page de comparaison d'un constat (spec 7.1, §15.1), lue sur de vrais constats du détecteur.

const sitemap = (y = 10) => access('#plan', 'link', { rect: box(20, y) });
const search = (kind: 'field' | 'link' = 'field', x = 1000) =>
  access('#q', kind, { rect: box(x, 10) });
const menu = (name: string, y = 60) => nav('#menu', { name, rect: box(0, y) });

/** Constats de la deuxième page, comparée à la première. */
function compare(first: Parameters<typeof features>[0], second: Parameters<typeof features>[0]) {
  const pages = [pageData('page-1', features(first)), pageData('page-2', features(second))];
  return findingsOf(analyzeSiteConsistency(pages), 'page-2');
}
const only = (findings: Finding[], ruleId: string): Finding => {
  const found = findings.find((finding) => finding.ruleId === ruleId);
  if (found === undefined) throw new Error(`Constat absent : ${ruleId}`);
  return found;
};

describe('comparedPageOf', () => {
  const full = {
    navBlocks: [menu('Menu principal')],
    search: search(),
    sitemap: sitemap(),
    fields: [field('#mail', 'Courriel', { type: 'email' })],
  };

  it.each([
    ['navigation-moved', { ...full, navBlocks: [menu('Menu principal', 400)] }],
    ['navigation-missing', { ...full, navBlocks: [] }],
    ['sitemap-access-missing', { ...full, sitemap: null }],
    ['sitemap-access-moved', { ...full, sitemap: sitemap(300) }],
    ['search-access-missing', { ...full, search: null }],
    ['search-access-different', { ...full, search: search('link') }],
    ['search-access-moved', { ...full, search: search('field', 20) }],
    [
      'label-inconsistent-across-pages',
      { ...full, fields: [field('#mail', 'Votre e-mail', { type: 'email' })] },
    ],
  ])('%s : page de référence', (ruleId, second) => {
    expect(comparedPageOf(only(compare(full, second), ruleId))).toBe('page-1');
  });

  it('constats propres à une page : aucune', () => {
    const findings = compare(
      {},
      {
        navBlocks: [],
        search: null,
        sitemap: null,
        fields: [
          field('#a', 'Courriel', { type: 'email' }),
          field('#b', 'Votre e-mail', { type: 'email' }),
        ],
      },
    );
    expect(comparedPageOf(only(findings, 'label-inconsistent'))).toBeNull();
    expect(comparedPageOf(only(findings, 'navigation-systems-missing'))).toBeNull();
  });

  it('un nom choisi par le site ne désigne jamais la page', () => {
    const named = { ...full, navBlocks: [menu('Voir aussi sur page-9')] };
    const moved = { ...full, navBlocks: [menu('Voir aussi sur page-9', 400)] };
    expect(comparedPageOf(only(compare(named, moved), 'navigation-moved'))).toBe('page-1');
  });
});
