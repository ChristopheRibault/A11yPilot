import type { Evidence, Finding } from '../model/index.ts';
import type { Dossier } from './dossier.ts';

/** Constat « à vérifier » d'une règle, sur un élément (ou sans élément). */
export function reviewFinding(
  key: string,
  selector: string | null,
  fields: Partial<Pick<Finding, 'criterion' | 'message'>> & { evidence?: Evidence[] } = {},
): Finding {
  const [detector = '', ruleId = ''] = key.split('/');
  return {
    criterion: fields.criterion ?? '9.1',
    detector,
    ruleId,
    level: 'review',
    message: fields.message ?? 'Constat de test.',
    evidence: [
      ...(selector === null
        ? [{ kind: 'excerpt' as const, value: 'Page entière' }]
        : [{ kind: 'element' as const, selector, html: '<p data-prive="secret">HTML</p>' }]),
      ...(fields.evidence ?? []),
    ],
  };
}

/** Dossier de `count` constats retrouvés, sans image. */
export function dossierOf(count: number, overrides: Partial<Dossier> = {}): Dossier {
  return {
    shared: {},
    sharedImages: [],
    items: Array.from({ length: count }, (_, i) => ({
      id: `c-${i + 1}`,
      missing: false,
      detail: {},
      images: [],
    })),
    images: [],
    ...overrides,
  };
}
