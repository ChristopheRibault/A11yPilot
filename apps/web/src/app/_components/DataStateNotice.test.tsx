import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DataStateNotice } from './DataStateNotice.tsx';

// Pages d'état (spec UI.9, §3.3 et §3.4) : chaque cause dit quoi faire.

const errorHtml = (cause: 'version' | 'unreadable' | 'corrupt') =>
  renderToStaticMarkup(
    <DataStateNotice state={{ kind: 'error', cause, message: 'Message technique.' }} />,
  );

describe('DataStateNotice', () => {
  it.each([
    ['version', 'Base créée par une version plus récente', 'warning', 'Mettez l’outil à jour'],
    ['unreadable', 'Base d’audits illisible', 'error', 'sauvegarde'],
    ['corrupt', 'Audit illisible', 'error', 'Les autres audits'],
  ] as const)('%s : titre, ton, conseil, détail technique replié', (cause, title, tone, advice) => {
    const html = errorHtml(cause);
    expect(html).toContain(`>${title}</h2>`);
    expect(html).toContain(`data-tone="${tone}"`);
    expect(html).toContain(advice);
    expect(html).toMatch(/<details><summary>Détail technique<\/summary>.*Message technique\./);
  });

  it('audit corrompu seulement : lien vers la liste, qui reste lisible', () => {
    expect(errorHtml('corrupt')).toContain('href="/audits"');
    expect(errorHtml('version')).not.toContain('href="/audits"');
    expect(errorHtml('unreadable')).not.toContain('href="/audits"');
  });

  it('non configuré : deux étapes, ligne à copier dans .env', () => {
    const html = renderToStaticMarkup(<DataStateNotice state={{ kind: 'not-configured' }} />);
    expect(html.match(/<li>/g)).toHaveLength(2);
    expect(html).toContain('<code>A11Y_DATA_DIR=/chemin/vers/mes-audits</code>');
    expect(html).toContain('<code>pnpm web</code>');
  });

  it('base absente : « Créer un audit » avant la commande de la CLI, repliée', () => {
    const html = renderToStaticMarkup(
      <DataStateNotice state={{ kind: 'no-database', dataDir: '/donnees' }} />,
    );
    expect(html.indexOf('Créer un audit')).toBeLessThan(html.indexOf('<details>'));
    expect(html).toMatch(/<details><summary>Ou avec la ligne de commande<\/summary>.*--data/);
  });
});
