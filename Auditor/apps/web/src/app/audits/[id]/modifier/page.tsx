import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getEditForm, quoted } from '../../../../server/services/index.ts';
import { Breadcrumb, PageHeader } from '../../../../ui/index.ts';
import { DataStateNotice } from '../../../_components/DataStateNotice.tsx';
import { AuditForm } from '../../_components/AuditForm.tsx';
import { formStateFrom, formTitle, type FormSearchParams } from '../../_components/form-state.ts';
import { loadAudit } from '../../_components/load.ts';
import { postPaths } from '../../_lib/form-posts.ts';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<FormSearchParams>;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { id } = await params;
  const loaded = loadAudit((ctx) => getEditForm(ctx, id).title);
  if (loaded.unavailable !== undefined) return { title: 'Modifier' };
  return { title: formTitle(`Modifier ${quoted(loaded.value)}`, await searchParams) };
}

/** Modification d'un brouillon ou d'un audit interrompu (spec 5.2, §6.2). */
export default async function EditAuditPage({ params, searchParams }: Readonly<Props>) {
  const { id } = await params;
  const loaded = loadAudit((ctx) => ({ ...getEditForm(ctx, id), ai: ctx.aiAvailable }));
  if (loaded.unavailable !== undefined) {
    return (
      <>
        <PageHeader title="Modifier" />
        <DataStateNotice state={loaded.unavailable} />
      </>
    );
  }
  const { title, editable, stateNote, fields: stored, ai } = loaded.value;
  // Audit lancé : plus rien à modifier, retour à sa vue d'ensemble.
  if (!editable) redirect(`/audits/${id}`);
  const { fields, errors, rows, focusRow } = formStateFrom(await searchParams, () => stored);
  return (
    <>
      <Breadcrumb
        items={[
          { label: 'Audits', href: '/' },
          { label: title, href: `/audits/${id}` },
          { label: 'Modifier' },
        ]}
      />
      <PageHeader title={`Modifier ${quoted(title)}`}>
        {stateNote !== null && <p>{stateNote}</p>}
      </PageHeader>
      <AuditForm
        fields={fields}
        rows={rows}
        focusRow={focusRow}
        errors={errors}
        aiAvailable={ai}
        submitLabel="Enregistrer"
        action={postPaths.update(id)}
        cancelHref={`/audits/${id}`}
      />
    </>
  );
}
