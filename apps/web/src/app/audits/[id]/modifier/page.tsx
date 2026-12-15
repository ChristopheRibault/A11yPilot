import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getEditForm, quoted } from '../../../../server/services/index.ts';
import { Breadcrumb, PageHeader } from '../../../../ui/index.ts';
import { AuditForm } from '../../_components/AuditForm.tsx';
import { formStateFrom, formTitle, type FormSearchParams } from '../../_components/form-state.ts';
import { loadAudit, loadTitle } from '../../_components/load.ts';
import { UnavailableScreen } from '../../_components/UnavailableScreen.tsx';
import { postPaths } from '../../_lib/form-posts.ts';
import { AUDIT_LIST_HREF } from '../../../../paths.ts';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<FormSearchParams>;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { id } = await params;
  const query = await searchParams;
  return {
    title: loadTitle(
      (ctx) => formTitle(`Modifier ${quoted(getEditForm(ctx, id).title)}`, query),
      'Modifier',
    ),
  };
}

/** Modification d'un brouillon ou d'un audit interrompu (spec 5.2, §6.2). */
export default async function EditAuditPage({ params, searchParams }: Readonly<Props>) {
  const { id } = await params;
  const loaded = loadAudit((ctx) => ({ ...getEditForm(ctx, id), ai: ctx.aiAvailable }));
  if (loaded.unavailable !== undefined) {
    return <UnavailableScreen title="Modifier" state={loaded.unavailable} />;
  }
  const { title, editable, stateNote, fields: stored, ai } = loaded.value;
  // Audit lancé : plus rien à modifier, retour à sa vue d'ensemble.
  if (!editable) redirect(`/audits/${id}`);
  const { fields, errors, rows, focusRow } = formStateFrom(await searchParams, () => stored);
  return (
    <>
      <Breadcrumb
        items={[
          { label: 'Audits', href: AUDIT_LIST_HREF },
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
