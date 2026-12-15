'use client';

import { useParams } from 'next/navigation';
import { ButtonLink } from '../../../ui/Button.tsx';

/** Retour à l'audit de l'adresse : `not-found.tsx` ne reçoit pas les paramètres (spec UI.9, §5). */
export function BackToAudit() {
  const { id } = useParams<{ id: string }>();
  return (
    <ButtonLink href={`/audits/${id}`} variant="primary">
      Retour à l’audit
    </ButtonLink>
  );
}
