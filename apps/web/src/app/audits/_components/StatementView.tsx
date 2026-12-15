import type {
  Statement,
  StatementBlock,
  StatementInline,
  StatementItem,
} from '@a11y-auditor/core/store';
import { missingMark } from '@a11y-auditor/core/store';

// Aperçu de la déclaration (spec 5.6, §6) : la même structure que le fichier téléchargé. Les clés par
// rang conviennent : le texte est recalculé en entier à chaque affichage.

function Inline({ part }: Readonly<{ part: StatementInline }>) {
  if (part.kind === 'link') return <a href={part.href}>{part.text}</a>;
  if (part.kind === 'missing') return <strong>{missingMark(part.label)}</strong>;
  return part.text;
}

function Inlines({ content }: Readonly<{ content: readonly StatementInline[] }>) {
  return content.map((part, index) => <Inline key={`${index}-${part.kind}`} part={part} />);
}

function Item({ item }: Readonly<{ item: StatementItem }>) {
  return (
    <li>
      <Inlines content={item.content} />
      {item.children.length > 0 && (
        <ul>
          {item.children.map((child) => (
            <li key={child}>{child}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

function Block({ block }: Readonly<{ block: StatementBlock }>) {
  if (block.kind === 'heading') {
    const Heading = block.level === 2 ? 'h2' : 'h3';
    return <Heading>{block.text}</Heading>;
  }
  if (block.kind === 'paragraph') {
    return (
      <p>
        <Inlines content={block.content} />
      </p>
    );
  }
  return (
    <ul>
      {block.items.map((item, index) => (
        <Item key={`${index}-${item.content.length}`} item={item} />
      ))}
    </ul>
  );
}

/** Corps de la déclaration, sans son titre de niveau 1 : l'écran porte déjà le sien. */
export function StatementView({ statement }: Readonly<{ statement: Statement }>) {
  return statement.blocks.map((block, index) => (
    <Block key={`${index}-${block.kind}`} block={block} />
  ));
}
