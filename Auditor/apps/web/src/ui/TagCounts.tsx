import type { ReactNode } from 'react';
import styles from './TagCounts.module.css';

export interface TagCountsProps {
  items: readonly { key: string; tag: ReactNode; count: number }[];
}

/**
 * Étiquettes suivies de leur nombre (spec UI.8, §5.2), dans l'ordre reçu ; nombres à zéro omis ; rien
 * n'est rendu s'il ne reste rien.
 */
export function TagCounts({ items }: TagCountsProps) {
  const shown = items.filter((item) => item.count > 0);
  if (shown.length === 0) return null;
  return (
    <ul className={styles['list']}>
      {shown.map((item) => (
        <li key={item.key} className={styles['item']}>
          {item.tag} <span className={styles['count']}>{item.count}</span>
        </li>
      ))}
    </ul>
  );
}
