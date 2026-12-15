import type { Metadata } from 'next';
import { NBSP, getStatementForm, reviewPaths } from '../../../../../server/services/index.ts';
import { Breadcrumb, Notice, PageHeader } from '../../../../../ui/index.ts';
import {
  formTitle,
  statementStateFrom,
  type FormSearchParams,
} from '../../../_components/form-state.ts';
import { loadAudit, loadTitle } from '../../../_components/load.ts';
import { StatementForm } from '../../../_components/StatementForm.tsx';
import { StatementUnavailable } from '../../../_components/StatementUnavailable.tsx';
import { UnavailableScreen } from '../../../_components/UnavailableScreen.tsx';
import { AUDIT_LIST_HREF } from '../../../../../paths.ts';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<FormSearchParams>;
}

const TITLE = 'Informations de la déclaration';
const titleOf = (audit: string) => `${TITLE}${NBSP}: ${audit}`;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { id } = await params;
  const query = await searchParams;
  return {
    title: loadTitle((ctx) => formTitle(titleOf(getStatementForm(ctx, id).title), query), TITLE),
  };
}

/** Saisie des informations de la déclaration (spec 5.6, §5). */
export default async function EditStatementPage({ params, searchParams }: Readonly<Props>) {
  const { id } = await params;
  const loaded = loadAudit((ctx) => getStatementForm(ctx, id));
  if (loaded.unavailable !== undefined) {
    return <UnavailableScreen title={TITLE} state={loaded.unavailable} />;
  }
  const { title, fields: initial, sourceNote, unavailable } = loaded.value;
  const { fields, errors, conflict } = statementStateFrom(await searchParams, initial);
  return (
    <>
      <Breadcrumb
        items={[
          { label: 'Audits', href: AUDIT_LIST_HREF },
          { label: title, href: `/audits/${id}` },
          { label: 'Déclaration d’accessibilité', href: reviewPaths.statement(id) },
          { label: 'Modifier' },
        ]}
      />
      <PageHeader title={titleOf(title)} />
      {unavailable === null ? (
        <>
          {conflict && (
            <Notice variant="error">
              <p>
                Cette déclaration a été modifiée entre-temps. Votre saisie est gardée ci-dessous :
                l’enregistrer remplacera la{' '}
                <a href={reviewPaths.statement(id)}>version enregistrée</a>.
              </p>
            </Notice>
          )}
          {sourceNote !== null && (
            <Notice>
              <p>{sourceNote}</p>
            </Notice>
          )}
          <StatementForm auditId={id} fields={fields} errors={errors} />
        </>
      ) : (
        <StatementUnavailable auditId={id} reason={unavailable} />
      )}
    </>
  );
}
