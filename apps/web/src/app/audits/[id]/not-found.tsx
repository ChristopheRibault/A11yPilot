import { EmptyState, PageHeader } from '../../../ui/index.ts';
import { AUDIT_LIST_LINK } from '../../_components/DataStateNotice.tsx';
import { AUDIT_NOT_FOUND } from '../_components/load.ts';

/** Audit inconnu (spec 5.1, §6.3 ; UI.9, §3.2). Titre du document : `loadTitle` de la page. */
export default function AuditNotFound() {
  return (
    <>
      <PageHeader title={AUDIT_NOT_FOUND} />
      <EmptyState action={AUDIT_LIST_LINK}>
        <p>
          Cet audit n’existe pas dans la base, ou il a été enregistré dans un autre dossier de
          données.
        </p>
      </EmptyState>
    </>
  );
}
