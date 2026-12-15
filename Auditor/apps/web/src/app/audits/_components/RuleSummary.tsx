import type { ReactNode } from 'react';
import type { FindingDetailGroup } from '../../../server/services/index.ts';
import { SecondaryLine, Tag, type TagTone } from '../../../ui/index.ts';

const LEVELS: Readonly<Record<FindingDetailGroup['level'], { label: string; tone: TagTone }>> = {
  certain: { label: 'Certain', tone: 'danger' },
  review: { label: 'À vérifier', tone: 'warning' },
  ai: { label: 'Proposition de l’IA', tone: 'info' },
};

/**
 * Tête de la carte d'une règle (spec UI.6, §3.3 ; UI.7, §3.2), commune à l'écran d'un critère et aux
 * constats hors grille : niveau, message (`title`, titre ou texte selon l'écran), règle,
 * recommandation, documentation.
 */
export function RuleSummary({
  group,
  title,
}: Readonly<{
  group: Pick<FindingDetailGroup, 'source' | 'level' | 'count' | 'recommendation' | 'help'>;
  title: ReactNode;
}>) {
  const level = LEVELS[group.level];
  return (
    <>
      <div>
        <Tag tone={level.tone}>{level.label}</Tag> {title}
        <SecondaryLine>
          Règle {group.source}
          {group.help !== null && (
            <>
              {' · '}
              <a href={group.help.href}>{group.help.label}</a>
            </>
          )}
        </SecondaryLine>
      </div>
      {group.recommendation !== null && <p>{group.recommendation}</p>}
    </>
  );
}
