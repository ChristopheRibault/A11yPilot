import type { Metadata } from 'next';
import {
  NBSP,
  getStatementScreen,
  reviewPaths,
  type StatementScreen,
} from '../../../../server/services/index.ts';
import { Breadcrumb, ButtonLink, Card, Notice, PageHeader } from '../../../../ui/index.ts';
import { loadAudit, loadTitle } from '../../_components/load.ts';
import { StatementUnavailable } from '../../_components/StatementUnavailable.tsx';
import { StatementView } from '../../_components/StatementView.tsx';
import { UnavailableScreen } from '../../_components/UnavailableScreen.tsx';
import { AUDIT_LIST_HREF } from '../../../../paths.ts';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string }>;
}

const TITLE = 'Déclaration d’accessibilité';
const titleOf = (audit: string) => `${TITLE}${NBSP}: ${audit}`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: loadTitle((ctx) => titleOf(getStatementScreen(ctx, id).title), TITLE) };
}

/** Aperçu de la déclaration d'accessibilité (spec 5.6, §5). */
export default async function StatementPage({ params }: Readonly<Props>) {
  const { id } = await params;
  const loaded = loadAudit((ctx) => getStatementScreen(ctx, id));
  if (loaded.unavailable !== undefined) {
    return <UnavailableScreen title={TITLE} state={loaded.unavailable} />;
  }
  const screen = loaded.value;
  return (
    <>
      <Breadcrumb
        items={[
          { label: 'Audits', href: AUDIT_LIST_HREF },
          { label: screen.title, href: `/audits/${id}` },
          { label: TITLE },
        ]}
      />
      <PageHeader
        title={titleOf(screen.title)}
        {...(screen.unavailable === null
          ? { actions: <Actions auditId={id} downloadable={screen.downloadable} /> }
          : {})}
      />
      {screen.unavailable !== null && (
        <StatementUnavailable auditId={id} reason={screen.unavailable} />
      )}
      {screen.statement !== null && (
        <>
          <Notes screen={screen} />
          <Card>
            <StatementView statement={screen.statement} />
          </Card>
        </>
      )}
    </>
  );
}

function Actions({ auditId, downloadable }: Readonly<{ auditId: string; downloadable: boolean }>) {
  return (
    <>
      {downloadable && (
        <ButtonLink href={reviewPaths.downloadStatement(auditId)} variant="primary">
          Télécharger (HTML)
        </ButtonLink>
      )}
      <ButtonLink
        href={reviewPaths.editStatement(auditId)}
        variant={downloadable ? 'secondary' : 'primary'}
      >
        Modifier les informations
      </ButtonLink>
    </>
  );
}

/** Ce qu'il faut savoir avant de transmettre le brouillon : hors du texte de la déclaration. */
function Notes({ screen }: Readonly<{ screen: StatementScreen }>) {
  const { missing, warnings, validityNote } = screen;
  return (
    <>
      <Notice>
        <p>
          Brouillon à relire par l’organisme : il le publie sur son site et en est responsable.
          {validityNote !== null && ` ${validityNote}`}
        </p>
      </Notice>
      {missing.length > 0 && (
        <Notice variant="warning">
          <p>À compléter avant de télécharger{NBSP}:</p>
          <ul>
            {missing.map(({ label, href }) => (
              <li key={href}>
                <a href={href}>{label}</a>
              </li>
            ))}
          </ul>
        </Notice>
      )}
      {warnings.length > 0 && (
        <Notice variant="warning">
          {warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </Notice>
      )}
    </>
  );
}
