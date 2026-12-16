import { loadRgaaReferential } from '@allytandem/core/store';

/**
 * Critères couverts par au moins un détecteur, par mode de vérification (spec UI.10, §6). Tous les
 * autres se vérifient à la main. Comparé aux détecteurs du moteur par `coverage.test.ts` : le moteur
 * est trop lourd pour être chargé par les écrans.
 */
const COVERED: Readonly<Record<'automatic' | 'ai' | 'sample', ReadonlySet<string>>> = {
  automatic: new Set([
    ...['1.1', '2.1', '2.2', '3.2', '4.3', '4.10', '5.2', '5.4', '5.6', '5.7', '6.2', '7.1', '7.3'],
    ...['8.1', '8.2', '8.3', '8.4', '8.5', '8.8', '9.1', '9.2', '9.3'],
    ...['10.4', '10.6', '10.7', '10.8', '10.11', '10.12', '11.1', '11.9', '11.13'],
    ...['12.7', '12.8', '12.9', '13.1', '13.2', '13.8', '13.9'],
  ]),
  ai: new Set(['1.3', '6.1', '8.6', '11.2']),
  sample: new Set(['11.3', '12.1', '12.2', '12.4', '12.5']),
};

/** Critères d'une thématique, par mode de vérification. */
export interface ThemeCoverage {
  /** « 1. Images ». */
  title: string;
  automatic: string[];
  ai: string[];
  sample: string[];
  manual: string[];
}

export interface CoverageSummary {
  counts: {
    total: number;
    covered: number;
    automatic: number;
    ai: number;
    sample: number;
    manual: number;
  };
  themes: ThemeCoverage[];
}

/** Ce que l'outil vérifie, pour la page d'accueil : décomptes calculés et détail par thématique. */
export function coverageSummary(): CoverageSummary {
  const { criteria, themes } = loadRgaaReferential('4.1.2');
  const isManual = (id: string) => !Object.values(COVERED).some((ids) => ids.has(id));
  const details = themes.map((theme) => {
    const ids = criteria.filter((c) => c.theme === theme.number).map((c) => c.id);
    return {
      title: `${theme.number}. ${theme.title}`,
      automatic: ids.filter((id) => COVERED.automatic.has(id)),
      ai: ids.filter((id) => COVERED.ai.has(id)),
      sample: ids.filter((id) => COVERED.sample.has(id)),
      manual: ids.filter(isManual),
    };
  });
  const count = (mode: 'automatic' | 'ai' | 'sample' | 'manual') =>
    details.reduce((sum, theme) => sum + theme[mode].length, 0);
  const manual = count('manual');
  return {
    counts: {
      total: criteria.length,
      covered: criteria.length - manual,
      automatic: count('automatic'),
      ai: count('ai'),
      sample: count('sample'),
      manual,
    },
    themes: details,
  };
}
