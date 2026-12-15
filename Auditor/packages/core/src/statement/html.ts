import { missingMark, type Statement, type StatementBlock, type StatementInline } from './build.ts';

const ENTITIES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const escape = (value: string): string =>
  value.replaceAll(/[&<>"']/g, (character) => ENTITIES[character] ?? character);

/** Style minimal : lecture confortable, rien qui déborde à 320 px. */
const STYLE = `
body { margin: 0 auto; padding: 1.5rem; max-width: 45rem; font-family: system-ui, sans-serif; line-height: 1.6; color: #1a1a1a; background: #fff; overflow-wrap: anywhere; }
h1, h2, h3 { line-height: 1.25; }
h2 { margin-top: 2.5rem; }
a { color: #0b4f9e; }
li { margin-block: 0.25rem; }
`;

function inline(part: StatementInline): string {
  if (part.kind === 'link') return `<a href="${escape(part.href)}">${escape(part.text)}</a>`;
  return escape(part.kind === 'missing' ? missingMark(part.label) : part.text);
}

const inlines = (content: readonly StatementInline[]) => content.map(inline).join('');

function block(value: StatementBlock): string {
  if (value.kind === 'heading') return `<h${value.level}>${escape(value.text)}</h${value.level}>`;
  if (value.kind === 'paragraph') return `<p>${inlines(value.content)}</p>`;
  const items = value.items.map(({ content, children }) => {
    const nested = children.map((child) => `<li>${escape(child)}</li>`).join('\n');
    return `<li>${inlines(content)}${nested === '' ? '' : `<ul>\n${nested}\n</ul>`}</li>`;
  });
  return `<ul>\n${items.join('\n')}\n</ul>`;
}

/** Page HTML complète et autonome : ni script, ni ressource distante (spec 5.6, §5.2). */
export function statementToHtml(statement: Statement): string {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(statement.documentTitle)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>${escape(statement.title)}</h1>
${statement.blocks.map(block).join('\n')}
</main>
</body>
</html>
`;
}
