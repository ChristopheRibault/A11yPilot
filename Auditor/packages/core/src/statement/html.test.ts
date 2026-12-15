import { describe, expect, it } from 'vitest';
import { buildStatement, statementToHtml, type Statement } from './index.ts';
import { statementAuditFixture, statementFieldsFixture } from './statement.fixture.ts';

const simple = (blocks: Statement['blocks']): Statement => ({
  title: 'Déclaration d’accessibilité',
  documentTitle: 'Déclaration d’accessibilité : Médiathèque des Tilleuls',
  blocks,
});

describe('statementToHtml : fichier autonome (spec 5.6, §5.2)', () => {
  it('document complet : doctype, langue, encodage, titre, un seul titre de niveau 1, zone principale', () => {
    const html = statementToHtml(simple([]));
    expect(html).toMatch(/^<!doctype html>\n<html lang="fr">/i);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(html).toContain('<title>Déclaration d’accessibilité : Médiathèque des Tilleuls</title>');
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html).toContain('<h1>Déclaration d’accessibilité</h1>');
    expect(html).toMatch(/<main>[\s\S]*<\/main>/);
  });

  it('titres, paragraphes, listes, sous-listes, liens, champ manquant', () => {
    const html = statementToHtml(
      simple([
        { kind: 'heading', level: 2, text: 'Contact' },
        { kind: 'heading', level: 3, text: 'Adresse' },
        {
          kind: 'paragraph',
          content: [
            { kind: 'text', text: 'Écrire à ' },
            { kind: 'link', text: 'la mairie', href: 'https://exemple.fr/?a=1&b=2' },
          ],
        },
        {
          kind: 'list',
          items: [
            { content: [{ kind: 'text', text: 'Courrier' }], children: ['Ville', '75000 Paris'] },
            { content: [{ kind: 'missing', label: 'contact' }], children: [] },
          ],
        },
      ]),
    ).replace(/>\s+</g, '><');
    expect(html).toContain('<h2>Contact</h2><h3>Adresse</h3>');
    expect(html).toContain(
      '<p>Écrire à <a href="https://exemple.fr/?a=1&amp;b=2">la mairie</a></p>',
    );
    expect(html).toContain(
      '<ul><li>Courrier<ul><li>Ville</li><li>75000 Paris</li></ul></li><li>[À compléter : contact]</li></ul>',
    );
  });

  it('textes hostiles échappés partout : titre, texte, lien, sous-liste', () => {
    const hostile = '"><script>alert(1)</script>&\'';
    const html = statementToHtml({
      title: hostile,
      documentTitle: hostile,
      blocks: [
        { kind: 'heading', level: 2, text: hostile },
        { kind: 'paragraph', content: [{ kind: 'text', text: hostile }] },
        {
          kind: 'list',
          items: [
            {
              content: [
                { kind: 'link', text: hostile, href: `https://exemple.fr/${hostile}` },
                { kind: 'missing', label: hostile },
              ],
              children: [hostile],
            },
          ],
        },
      ],
    });
    expect(html).not.toContain('<script');
    expect(html).toContain('href="https://exemple.fr/&quot;&gt;&lt;script&gt;');
    expect(html.match(/&lt;script&gt;/g)?.length).toBe(8);
  });

  it('ni script, ni ressource distante, ni gestionnaire d’événement', () => {
    const html = statementToHtml(buildStatement(statementFieldsFixture(), statementAuditFixture()));
    expect(html).toContain('<style>');
    expect(html).not.toMatch(/<script|<link|<img|<iframe|\ssrc=|@import|url\(|\son\w+=/i);
  });
});
