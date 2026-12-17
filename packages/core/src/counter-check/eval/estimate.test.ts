import { describe, expect, it } from 'vitest';
import { COUNTER_CHECK_RESPONSE_SCHEMA } from '../opinions.ts';
import { createEstimatingGateway } from './estimate.ts';

// Estimation avant tout appel (spec 7.1, §15.4).

/** En-tête d'un PNG de ces dimensions : seule la taille est lue. */
function png(width: number, height: number): Uint8Array {
  const data = new Uint8Array(24);
  const view = new DataView(data.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return data;
}
const image = (width: number, height: number) => ({
  label: 'img-1 : fenêtre',
  mediaType: 'image/png' as const,
  data: png(width, height),
});
const user = `<donnees>\n${JSON.stringify({ items: [{ id: 'c-1' }, { id: 'c-2' }] })}\n</donnees>`;
const price = { inputPerMTok: 4, outputPerMTok: 20 };

describe('createEstimatingGateway', () => {
  it('répond « indécis » pour chaque constat, sans appel facturé', async () => {
    const { gateway } = createEstimatingGateway('modele', price);
    const request = { system: 's', user, schema: COUNTER_CHECK_RESPONSE_SCHEMA };
    const answer = await gateway.ask(request);
    expect(answer).toMatchObject({ ok: true, calls: [], cached: false, warnings: [] });
    if (!answer.ok) return;
    expect(answer.value.items.map(({ id, opinion }) => [id, opinion])).toEqual([
      ['c-1', 'indecis'],
      ['c-2', 'indecis'],
    ]);
    expect(gateway.model).toBe('modele');
  });

  it('compte demandes, images et jetons ; coût au prix du modèle', async () => {
    const { gateway, estimate } = createEstimatingGateway('modele', price);
    const request = { system: 's', user, schema: COUNTER_CHECK_RESPONSE_SCHEMA };
    await gateway.ask(request);
    const textOnly = estimate();
    expect(textOnly).toMatchObject({ requests: 1, images: 0 });
    await gateway.ask({ ...request, images: [image(1280, 800), image(320, 256)] });
    const total = estimate();
    expect(total).toMatchObject({ requests: 2, images: 2 });
    // Une image coûte en proportion de sa surface.
    const imageTokens = total.inputTokens - 2 * textOnly.inputTokens;
    expect(imageTokens).toBeGreaterThan(1000);
    expect(imageTokens).toBeLessThan(4000);
    expect(total.costUsd).toBeCloseTo((total.inputTokens * 4 + total.outputTokens * 20) / 1e6);
  });

  it('rien demandé : rien à payer', () => {
    expect(createEstimatingGateway('modele', price).estimate()).toEqual({
      requests: 0,
      images: 0,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
    });
  });
});
