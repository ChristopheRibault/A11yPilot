import { costOf, type LlmGateway, type ModelPrice } from '../../llm/index.ts';

// Estimation du coût avant tout appel (spec 7.1, §15).

export interface Estimate {
  requests: number;
  images: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

/** Ordres de grandeur, volontairement plutôt hauts : seul le plafond garantit la dépense. */
const CHARACTERS_PER_TOKEN = 3;
const PIXELS_PER_TOKEN = 750;
const OUTPUT_TOKENS_PER_FINDING = 250;

/** Surface d'un PNG, lue dans son en-tête. */
function pixelsOf(data: Uint8Array): number {
  const view = new DataView(data.buffer, data.byteOffset);
  return view.getUint32(16) * view.getUint32(20);
}

/** Identifiants des constats d'une demande (`c-1`, `c-2`…). */
const idsOf = (user: string): string[] =>
  [...user.matchAll(/"id":"(c-\d+)"/g)].map(([, id = '']) => id);

/** Passerelle qui n'appelle aucun fournisseur : compte ce qui partirait et répond « indécis ». */
export function createEstimatingGateway(
  model: string,
  price: ModelPrice,
): { gateway: LlmGateway; estimate: () => Estimate } {
  const counted = { requests: 0, images: 0, inputTokens: 0, outputTokens: 0 };
  const gateway: LlmGateway = {
    provider: 'fake',
    model,
    ask({ system, user, images = [], schema }) {
      const ids = idsOf(user);
      const pixels = images.reduce((sum, { data }) => sum + pixelsOf(data), 0);
      counted.requests += 1;
      counted.images += images.length;
      counted.inputTokens += Math.ceil(
        (system.length + user.length) / CHARACTERS_PER_TOKEN + pixels / PIXELS_PER_TOKEN,
      );
      counted.outputTokens += ids.length * OUTPUT_TOKENS_PER_FINDING;
      const items = ids.map((id) => ({ id, opinion: 'indecis', reason: 'Estimation.' }));
      const value = schema.parse({ items });
      return Promise.resolve({ ok: true, value, calls: [], cached: false, warnings: [] });
    },
  };
  const estimate = (): Estimate => ({
    ...counted,
    costUsd: costOf(price, counted.inputTokens, counted.outputTokens),
  });
  return { gateway, estimate };
}
