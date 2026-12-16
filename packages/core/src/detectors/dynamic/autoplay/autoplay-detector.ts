import type { Detector } from '../../../model/index.ts';
import { analyzeAutoplay } from './analyze.ts';
import { AUTOPLAY_DETECTOR_ID } from './ids.ts';
import { prepareAutoplay, probeAutoplay } from './probe.ts';

export const AUTOPLAY_DETECTOR_VERSION = '1.1.0';

/** Détecteur dynamique : son lancé automatiquement (4.10). */
export function createAutoplayDetector(): Detector {
  return {
    id: AUTOPLAY_DETECTOR_ID,
    version: AUTOPLAY_DETECTOR_VERSION,
    kind: 'dynamic',
    criteria: ['4.10'],
    prepare: prepareAutoplay,
    run: async ({ page }) => analyzeAutoplay(await probeAutoplay(page)),
  };
}
