import { PROPOSED_STATUS_LABELS, type ProposedStatus } from '@a11y-auditor/core/store';
import { Tag, type TagTone } from './Tag.tsx';

export interface StatusTagProps {
  status: ProposedStatus;
}

const TONES: Readonly<Record<ProposedStatus, TagTone>> = {
  non_conforme: 'danger',
  a_verifier: 'warning',
  aucun_probleme_detecte: 'success',
  non_applicable: 'neutral',
  non_evalue: 'pending',
};

/** Statut proposé par l'outil en toutes lettres (jamais la seule couleur), en contour. */
export function StatusTag({ status }: StatusTagProps) {
  return (
    <Tag tone={TONES[status]} fill="outline">
      {PROPOSED_STATUS_LABELS[status].one}
    </Tag>
  );
}
