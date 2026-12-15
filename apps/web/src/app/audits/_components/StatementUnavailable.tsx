import { ButtonLink, EmptyState } from '../../../ui/index.ts';

/** Déclaration indisponible (spec 5.6, §4, règle 1) : la raison, et le retour à l'audit. */
export function StatementUnavailable({
  auditId,
  reason,
}: Readonly<{ auditId: string; reason: string }>) {
  return (
    <EmptyState
      tone="warning"
      action={
        <ButtonLink href={`/audits/${auditId}`} variant="primary">
          Retour à l’audit
        </ButtonLink>
      }
    >
      <p>{reason}</p>
    </EmptyState>
  );
}
