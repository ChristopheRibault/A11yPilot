import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { NBSP, getDeleteScreen, quoted } from '../../../../server/services/index.ts';
import {
  Breadcrumb,
  Button,
  ButtonLink,
  Card,
  FormActions,
  Notice,
  PageHeader,
} from '../../../../ui/index.ts';
import { DataStateNotice } from '../../../_components/DataStateNotice.tsx';
import { loadAudit } from '../../_components/load.ts';
import { postPaths } from '../../_lib/form-posts.ts';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string }>;
}

/** « Supprimer le brouillon « … » ? », espaces insécables (spec UI.3, §5.2). */
const deleteTitle = (title: string) => `Supprimer le brouillon ${quoted(title)}${NBSP}?`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const loaded = loadAudit((ctx) => getDeleteScreen(ctx, id).title);
  return {
    title: loaded.unavailable === undefined ? deleteTitle(loaded.value) : 'Supprimer le brouillon',
  };
}

/**
 * Confirmation de la suppression d'un brouillon (spec 5.2, §6.2 ; UI.3, §5.2) : page, pas de boîte
 * de dialogue ; récapitulatif de ce qui sera supprimé.
 */
export default async function DeleteAuditPage({ params }: Readonly<Props>) {
  const { id } = await params;
  const loaded = loadAudit((ctx) => getDeleteScreen(ctx, id));
  if (loaded.unavailable !== undefined) {
    return (
      <>
        <PageHeader title="Supprimer le brouillon" />
        <DataStateNotice state={loaded.unavailable} />
      </>
    );
  }
  const screen = loaded.value;
  if (!screen.deletable) redirect(`/audits/${id}`);
  return (
    <>
      <Breadcrumb
        items={[
          { label: 'Audits', href: '/' },
          { label: screen.title, href: `/audits/${id}` },
          { label: 'Supprimer' },
        ]}
      />
      <PageHeader title={deleteTitle(screen.title)} />
      <Notice variant="warning">
        <p>Cette action est définitive : le brouillon et ses pages prévues seront supprimés.</p>
      </Notice>
      <Card>
        <dl>
          <dt>Nom</dt>
          <dd>{screen.title}</dd>
          <dt>Créé le</dt>
          <dd>{screen.dateLabel}</dd>
          {screen.auditor !== null && (
            <>
              <dt>Auditeur</dt>
              <dd>{screen.auditor}</dd>
            </>
          )}
          <dt>Pages prévues</dt>
          <dd>
            {screen.pagesLabel}
            <ul>
              {screen.pages.map((url) => (
                <li key={url}>{url}</li>
              ))}
              {screen.morePages !== null && <li>{screen.morePages}</li>}
            </ul>
          </dd>
        </dl>
      </Card>
      <form method="post" action={postPaths.delete(id)}>
        <FormActions>
          <Button type="submit" variant="danger">
            Supprimer définitivement
          </Button>
          <ButtonLink href={`/audits/${id}`}>Annuler</ButtonLink>
        </FormActions>
      </form>
    </>
  );
}
