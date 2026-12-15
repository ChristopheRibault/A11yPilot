import type { ProposedStatus } from '@a11y-auditor/core/store';
import { StatusTag } from './StatusTag.tsx';
import { TagCounts } from './TagCounts.tsx';

export interface StatusCountsProps {
  items: readonly { status: ProposedStatus; count: number }[];
}

/** Propositions de l'outil en étiquettes suivies de leur nombre (spec UI.4, §5.2). */
export function StatusCounts({ items }: StatusCountsProps) {
  return (
    <TagCounts
      items={items.map(({ status, count }) => ({
        key: status,
        tag: <StatusTag status={status} />,
        count,
      }))}
    />
  );
}
