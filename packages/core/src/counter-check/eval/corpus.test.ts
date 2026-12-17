import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { findingSchema } from '../../model/index.ts';
import { COUNTER_CHECK_RULES } from '../rules.ts';
import { CORPUS } from './corpus.ts';

// Le corpus lui-même (spec 7.1, §15.2).

const dir = fileURLToPath(
  new URL('../../../../../fixtures/pages/counter-check/corpus/', import.meta.url),
);
const cases = CORPUS.flatMap((scenario) => scenario.cases);

describe('corpus', () => {
  it('au moins vingt vrais défauts et vingt erreurs de l’outil', () => {
    const count = (truth: string) => cases.filter((item) => item.truth === truth).length;
    expect(count('defect')).toBeGreaterThanOrEqual(20);
    expect(count('tool-error')).toBeGreaterThanOrEqual(20);
  });

  it('les trois erreurs du Jalon D', () => {
    const keys = cases.filter(({ milestone }) => milestone).map(({ key }) => key);
    expect(keys).toEqual([
      'keyboard/focus-loop',
      'skip-link/skip-link-missing',
      'site-consistency/navigation-missing',
    ]);
  });

  it('seulement des règles contre-vérifiées ; constats écrits à la main valides', () => {
    expect(cases.filter(({ key }) => !(key in COUNTER_CHECK_RULES))).toEqual([]);
    for (const { key, finding } of cases) {
      if (finding === undefined) continue;
      expect(findingSchema.safeParse(finding).success).toBe(true);
      expect(`${finding.detector}/${finding.ruleId}`).toBe(key);
    }
  });

  it('chaque scénario a un nom unique', () => {
    const ids = CORPUS.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('chaque page du dossier sert, chaque page citée existe', () => {
    const used = new Set(CORPUS.flatMap(({ pages }) => pages));
    const files = readdirSync(dir).filter((file) => file.endsWith('.html'));
    expect([...used].sort()).toEqual(files.sort());
  });

  it('pages neutres : rien de visible ne souffle la réponse', () => {
    for (const file of readdirSync(dir).filter((name) => name.endsWith('.html'))) {
      // Les commentaires HTML décrivent le cas ; ils ne sont jamais envoyés.
      const visible = readFileSync(`${dir}${file}`, 'utf8')
        .replace(/<!--.*?-->/gs, '')
        .replace(/<(script|style)>.*?<\/\1>/gs, '');
      expect(visible, file).not.toMatch(/piège|erreur|défaut|accessibilit|rgaa|évitement|boucle/i);
    }
  });
});
