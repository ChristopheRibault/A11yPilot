import type { Metadata } from 'next';
import { getUnmappedScreen, unfoldedByDefault } from '../../../../../../server/services/index.ts';
import {
  Breadcrumb,
  ButtonLink,
  Card,
  CardGrid,
  EmptyState,
  Notice,
  PageHeader,
  PageTitle,
  SecondaryLine,
} from '../../../../../../ui/index.ts';
import { DataStateNotice } from '../../../../../_components/DataStateNotice.tsx';
import { FindingDetails } from '../../../../_components/FindingDetails.tsx';
import { RuleSummary } from '../../../../_components/RuleSummary.tsx';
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
  const back = <ButtonLink href={screen.page.href}>Retour à la grille</ButtonLink>;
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
      <PageHeader
        title="Constats hors grille"
        {...(screen.groups.length === 0 ? {} : { actions: back })}
      >
        <p>
          {screen.page.heading} <SecondaryLine>{screen.page.url}</SecondaryLine>
        </p>
        {screen.summary !== null && <p>{screen.summary}</p>}
      </PageHeader>
      {screen.groups.length === 0 ? (
        <EmptyState title="Aucun constat" action={back}>
          <p>Aucun constat hors grille pour cette page.</p>
        </EmptyState>
      ) : (
        <>
          <Notice>
            <p>
              Ces constats ne sont rattachés à aucun critère du RGAA. Ils peuvent aider à juger un
              critère, mais ne changent aucune proposition.
            </p>
          </Notice>
          <CardGrid layout="stack">
            {screen.groups.map((group, index) => (
              <Card key={group.source} as="section" labelledBy={`regle-${index + 1}`}>
                <RuleSummary
                  group={group}
                  title={
                    <h2 id={`regle-${index + 1}`}>
                      {group.message}
                      {group.count > 1 && ` (${group.count} constats)`}
                    </h2>
                  }
                />
                <FindingDetails findings={group.findings} open={unfoldedByDefault(group.count)} />
              </Card>
            ))}
          </CardGrid>
          <p>{back}</p>
        </>
      )}
    </>
  );
}
