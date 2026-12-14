import type { ProposedStatus } from '@a11y-auditor/core/store';
import styles from './StatusCounts.module.css';
import { StatusTag } from './StatusTag.tsx';

export interface StatusCountsProps {
  items: readonly { status: ProposedStatus; count: number }[];
}

/**
 * Propositions de l'outil en étiquettes suivies de leur nombre (spec UI.4, §5.2), dans l'ordre reçu ;
 * statuts à zéro omis ; rien n'est rendu s'il ne reste rien.
 */
export function StatusCounts({ items }: StatusCountsProps) {
  const shown = items.filter((item) => item.count > 0);
  if (shown.length === 0) return null;
  return (
    <ul className={styles['list']}>
      {shown.map((item) => (
        <li key={item.status} className={styles['item']}>
          <StatusTag status={item.status} /> <span className={styles['count']}>{item.count}</span>
        </li>
      ))}
    </ul>
  );
}
