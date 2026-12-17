import { z } from 'zod';
import { truncateExcerpt } from '../detectors/excerpt.ts';
import type { Dossier } from './dossier.ts';

// Réponse de l'IA → un avis par constat (spec 7.1, §5).

export const OPINIONS = ['confirme', 'erreur_probable', 'indecis'] as const;
export type Opinion = (typeof OPINIONS)[number];

export const COUNTER_CHECK_RESPONSE_SCHEMA = z.object({
  items: z.array(z.object({ id: z.string(), opinion: z.enum(OPINIONS), reason: z.string() })),
});
export type CounterCheckResponse = z.infer<typeof COUNTER_CHECK_RESPONSE_SCHEMA>;

export const MAX_OPINION_REASON_LENGTH = 300;

const undecided = (reason: string) => ({ opinion: 'indecis' as const, reason });

/** Un avis par élément du dossier, dans l'ordre ; `response` nul : rien n'a été demandé. */
export function opinionsFrom(
  dossier: Dossier,
  response: CounterCheckResponse | null,
): { opinion: Opinion; reason: string }[] {
  return dossier.items.map(({ id, missing }) => {
    if (missing) return undecided('Élément introuvable ou invisible dans la page rechargée.');
    const [first, ...others] = response?.items.filter((item) => item.id === id) ?? [];
    if (first === undefined) return undecided("L'IA n'a pas répondu pour ce constat.");
    if (others.some(({ opinion }) => opinion !== first.opinion))
      return undecided("L'IA a donné deux avis contraires pour ce constat.");
    const reason = first.reason.trim();
    if (reason === '') return undecided("L'IA a donné un avis sans raison.");
    return { opinion: first.opinion, reason: truncateExcerpt(reason, MAX_OPINION_REASON_LENGTH) };
  });
}
