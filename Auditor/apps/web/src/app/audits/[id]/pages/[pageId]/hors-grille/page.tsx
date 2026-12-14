import type { Metadata } from 'next';
import { getUnmappedScreen } from '../../../../../../server/services/index.ts';
import { Breadcrumb, PageTitle } from '../../../../../../ui/index.ts';
import { DataStateNotice } from '../../../../../_components/DataStateNotice.tsx';
import { FindingList } from '../../../../_components/FindingDetails.tsx';
import { loadAudit } from '../../../../_components/load.ts';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string; pageId: string }>;
}

async function load(params: Props['params']) {
  const { id, pageId } = await params;
  return loadAudit((ctx) => getUnmappedScreen(ctx, id, pageId));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const loaded = await load(params);
  return {
    title:
      loaded.unavailable === undefined
        ? `Constats hors grille – ${loaded.value.page.title}`
        : 'Constats hors grille',
  };
}

/** Constats rattachés à aucun critère du RGAA (spec 5.4, §5). */
export default async function UnmappedScreen({ params }: Readonly<Props>) {
  const loaded = await load(params);
  if (loaded.unavailable !== undefined) {
    return (
      <>
        <PageTitle>Constats hors grille</PageTitle>
        <DataStateNotice state={loaded.unavailable} />
      </>
    );
  }
  const screen = loaded.value;
  return (
    <>
      <Breadcrumb
        items={[
          { label: 'Audits', href: '/' },
          { label: screen.auditTitle, href: screen.auditHref },
          { label: `Grille : ${screen.page.title}`, href: screen.page.href },
          { label: 'Constats hors grille' },
        ]}
      />
      <PageTitle>Constats hors grille</PageTitle>
      <p>
        Page : {screen.page.title} ({screen.page.url})
      </p>
      {screen.groups.length === 0 ? (
        <p>Aucun constat hors grille pour cette page.</p>
      ) : (
        <>
          <p>
            Ces constats ne sont rattachés à aucun critère du RGAA. Ils peuvent aider à juger un
            critère, mais ne changent aucune proposition.
          </p>
          {screen.groups.map((group, index) => (
            <section key={group.source} aria-labelledby={`regle-${index + 1}`}>
              <h2 id={`regle-${index + 1}`}>
                {group.message} ({group.source}
                {group.count > 1 && `, ${group.count} constats`})
              </h2>
              <FindingList findings={group.findings} />
            </section>
          ))}
        </>
      )}
    </>
  );
}
