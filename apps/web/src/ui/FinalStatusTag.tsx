import type { FinalStatus } from '@a11y-auditor/core/store';
import styles from './FinalStatusTag.module.css';
import { Tag, type TagTone } from './Tag.tsx';

const LABELS: Readonly<Record<FinalStatus, string>> = {
  C: 'Conforme',
  NC: 'Non conforme',
  NA: 'Non applicable',
};

const TONES: Readonly<Record<FinalStatus, TagTone>> = {
  C: 'success',
  NC: 'danger',
  NA: 'neutral',
};

/**
 * Statut final décidé par l'auditeur (spec UI.5, §5.2) : étiquette pleine ; « Non testé » (`null`)
 * en texte secondaire, pour que les critères décidés ressortent.
 */
export function FinalStatusTag({ status }: Readonly<{ status: FinalStatus | null }>) {
  if (status === null) return <span className={styles['untested']}>Non testé</span>;
  return <Tag tone={TONES[status]}>{LABELS[status]}</Tag>;
}
