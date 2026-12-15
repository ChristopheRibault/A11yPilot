import { ButtonLink, EmptyState, PageHeader } from '../../../../../ui/index.ts';
import { AUDIT_LIST_HREF } from '../../../../_components/DataStateNotice.tsx';
import { BackToAudit } from '../../../_components/BackToAudit.tsx';
import { REVIEW_NOT_FOUND } from '../../../_components/load.ts';

/** Page ou critère inconnu d'un audit qui existe (spec UI.9, §3.2). */
export default function ReviewNotFound() {
  return (
    <>
      <PageHeader title={REVIEW_NOT_FOUND} />
      <EmptyState
        action={
          <>
            <BackToAudit />
            <ButtonLink href={AUDIT_LIST_HREF}>Liste des audits</ButtonLink>
          </>
        }
      >
        <p>
          Cet audit n’a pas de page ou de critère à cette adresse, ou la page n’a pas pu être
          auditée.
        </p>
      </EmptyState>
    </>
  );
}
