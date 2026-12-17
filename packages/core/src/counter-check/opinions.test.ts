import { describe, expect, it } from 'vitest';
import { dossierOf } from './counter-check.fixture.ts';
import { MAX_OPINION_REASON_LENGTH, opinionsFrom, type Opinion } from './opinions.ts';

// Réponse → avis (spec 7.1, §5) : le doute donne toujours `indecis`.

const answer = (id: string, opinion: Opinion, reason = 'Le texte est entier sur l’image.') => ({
  id,
  opinion,
  reason,
});

describe('opinionsFrom', () => {
  it('un avis par constat, dans l’ordre du dossier', () => {
    const opinions = opinionsFrom(dossierOf(3), {
      items: [
        answer('c-3', 'indecis', 'Image trop petite.'),
        answer('c-1', 'confirme', 'Texte coupé.'),
        answer('c-2', 'erreur_probable'),
      ],
    });
    expect(opinions).toEqual([
      { opinion: 'confirme', reason: 'Texte coupé.' },
      { opinion: 'erreur_probable', reason: 'Le texte est entier sur l’image.' },
      { opinion: 'indecis', reason: 'Image trop petite.' },
    ]);
  });

  it('constat sans réponse : indécis, identifiant inconnu ignoré', () => {
    const opinions = opinionsFrom(dossierOf(1), { items: [answer('c-9', 'erreur_probable')] });
    expect(opinions).toEqual([
      { opinion: 'indecis', reason: expect.stringContaining('pas répondu') as string },
    ]);
  });

  it('deux avis différents pour un constat : indécis', () => {
    const items = [answer('c-1', 'confirme'), answer('c-1', 'erreur_probable')];
    expect(opinionsFrom(dossierOf(1), { items })[0]?.opinion).toBe('indecis');
  });

  it('deux fois le même avis : gardé', () => {
    const items = [answer('c-1', 'confirme'), answer('c-1', 'confirme')];
    expect(opinionsFrom(dossierOf(1), { items })[0]?.opinion).toBe('confirme');
  });

  it.each(['', '   '])('avis sans raison (%j) : indécis', (reason) => {
    const opinions = opinionsFrom(dossierOf(1), {
      items: [answer('c-1', 'erreur_probable', reason)],
    });
    expect(opinions[0]?.opinion).toBe('indecis');
    expect(opinions[0]?.reason).not.toBe('');
  });

  it('élément introuvable : indécis, quoi que dise l’IA', () => {
    const dossier = dossierOf(1);
    for (const item of dossier.items) item.missing = true;
    const expected = [
      { opinion: 'indecis', reason: expect.stringContaining('introuvable') as string },
    ];
    expect(opinionsFrom(dossier, { items: [answer('c-1', 'erreur_probable')] })).toEqual(expected);
    expect(opinionsFrom(dossier, null)).toEqual(expected);
  });

  it('raison coupée à 300 caractères', () => {
    const items = [answer('c-1', 'confirme', 'a'.repeat(400))];
    const reason = opinionsFrom(dossierOf(1), { items })[0]?.reason ?? '';
    expect(reason).toHaveLength(MAX_OPINION_REASON_LENGTH);
    expect(reason.endsWith('…')).toBe(true);
  });
});
