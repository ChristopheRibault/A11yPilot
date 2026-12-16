import {
  createFakeLlmClient,
  createLlmBudget,
  createLlmGateway,
  createStandardDetectors,
  createStandardSampleDetectors,
  loadRgaaReferential,
} from '@allytandem/core';
import { describe, expect, it } from 'vitest';
import { coverageSummary } from './coverage.ts';

// Critères couverts, affichés par la page d'accueil (spec UI.10, §4.4 et §6). L'application ne charge
// pas le moteur : ce test compare sa liste aux détecteurs réels. Un détecteur ajouté le fait échouer
// tant que `coverage.ts` n'est pas à jour.

const budget = createLlmBudget(1);
const gateway = createLlmGateway(createFakeLlmClient({ model: 'mini', responses: [] }), {
  budget,
  pricing: { mini: { inputPerMTok: 0, outputPerMTok: 0 } },
});
const pageDetectors = createStandardDetectors({ kind: 'enabled', gateway, budget, cacheDir: null });
const { criteria, themes } = loadRgaaReferential('4.1.2');

const coveredBy = (detectors: readonly { criteria: readonly string[] }[]) => {
  const covered = new Set(detectors.flatMap((detector) => detector.criteria));
  return criteria.map((criterion) => criterion.id).filter((id) => covered.has(id));
};

describe('coverageSummary (spec UI.10, §6)', () => {
  const summary = coverageSummary();
  const all = (mode: 'automatic' | 'ai' | 'sample' | 'manual') =>
    summary.themes.flatMap((theme) => theme[mode]);

  it('même répartition que les détecteurs du moteur', () => {
    expect(all('automatic')).toEqual(coveredBy(pageDetectors.filter((d) => d.kind !== 'ai')));
    expect(all('ai')).toEqual(coveredBy(pageDetectors.filter((d) => d.kind === 'ai')));
    expect(all('sample')).toEqual(coveredBy(createStandardSampleDetectors()));
  });

  it('chaque critère une seule fois, dans sa thématique', () => {
    const listed = [...all('automatic'), ...all('ai'), ...all('sample'), ...all('manual')];
    expect(listed.sort()).toEqual(criteria.map((criterion) => criterion.id).sort());
    expect(summary.themes.map((theme) => theme.title)).toEqual(
      themes.map((theme) => `${theme.number}. ${theme.title}`),
    );
    summary.themes.forEach((theme, index) => {
      const ids = [...theme.automatic, ...theme.ai, ...theme.sample, ...theme.manual];
      expect(ids.every((id) => id.startsWith(`${index + 1}.`))).toBe(true);
    });
  });

  it('décomptes calculés', () => {
    expect(summary.counts).toEqual({
      total: criteria.length,
      covered: all('automatic').length + all('ai').length + all('sample').length,
      automatic: all('automatic').length,
      ai: all('ai').length,
      sample: all('sample').length,
      manual: all('manual').length,
    });
  });
});
