import type { AuditStatus } from '@a11y-auditor/core/store';
import { Tag, type TagTone } from '../../ui/index.ts';

/** Ton de l'étiquette de chaque état d'un audit (spec UI.1, §5.3). */
const TONES: Readonly<Record<AuditStatus, TagTone>> = {
  draft: 'neutral',
  running: 'info',
  interrupted: 'warning',
  review: 'pending',
  done: 'success',
};

/** État d'un audit : étiquette pleine, libellé en toutes lettres. */
export function AuditStatusTag({
  status,
  label,
}: Readonly<{ status: AuditStatus; label: string }>) {
  return <Tag tone={TONES[status]}>{label}</Tag>;
}
