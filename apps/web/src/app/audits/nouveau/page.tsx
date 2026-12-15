import type { Metadata } from 'next';
import { aiConfigured, getDataState } from '../../../server/context.ts';
import { Breadcrumb, PageHeader } from '../../../ui/index.ts';
import { DataStateNotice } from '../../_components/DataStateNotice.tsx';
import { AuditForm } from '../_components/AuditForm.tsx';
import { formStateFrom, formTitle, type FormSearchParams } from '../_components/form-state.ts';
import { postPaths } from '../_lib/form-posts.ts';
import { AUDIT_LIST_HREF } from '../../../paths.ts';

export const dynamic = 'force-dynamic';

interface Props {
  searchParams: Promise<FormSearchParams>;
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return { title: formTitle('Nouvel audit', await searchParams) };
}

/** Nouvel audit (spec 5.2, §6.1) : la base est créée au premier brouillon. */
export default async function NewAuditPage({ searchParams }: Readonly<Props>) {
  const state = getDataState();
  const { fields, errors, rows, focusRow } = formStateFrom(await searchParams);
  return (
    <>
      <Breadcrumb items={[{ label: 'Audits', href: AUDIT_LIST_HREF }, { label: 'Nouvel audit' }]} />
      <PageHeader title="Nouvel audit" />
      {state.kind === 'not-configured' || state.kind === 'error' ? (
        <DataStateNotice state={state} />
      ) : (
        <AuditForm
          fields={fields}
          rows={rows}
          focusRow={focusRow}
          errors={errors}
          aiAvailable={
            state.kind === 'ready' ? state.context.aiAvailable : aiConfigured(process.env)
          }
          submitLabel="Créer le brouillon"
          action={postPaths.create}
          cancelHref={AUDIT_LIST_HREF}
        />
      )}
    </>
  );
}
