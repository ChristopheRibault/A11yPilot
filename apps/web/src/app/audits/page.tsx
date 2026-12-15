import type { Metadata } from 'next';
import { getDataState } from '../../server/context.ts';
import { getFlash } from '../../server/flash.ts';
import { auditListSummary, listAudits, type AuditListItem } from '../../server/services/index.ts';
import {
  ButtonLink,
  DataTable,
  Notice,
  PageHeader,
  ProgressBar,
  SecondaryLine,
} from '../../ui/index.ts';
import { AuditStatusTag } from '../_components/AuditStatusTag.tsx';
import { LIST_NOTICE_PARAM, type ListNotice } from './_lib/form-posts.ts';
import { DataStateNotice, NoAuditsNotice } from '../_components/DataStateNotice.tsx';
import { NEW_AUDIT_HREF } from '../../paths.ts';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Audits' };

interface Props {
  searchParams: Promise<Partial<Record<typeof LIST_NOTICE_PARAM, string | string[]>>>;
}

/** Message gardé par la dernière action (suppression d'un brouillon, spec UI.3, §5.3). */
function ListMessage({ notice }: Readonly<{ notice: ListNotice | undefined }>) {
  // Zone de statut toujours présente : le message est annoncé sans déplacer le focus.
  return (
    <div role="status">
      {notice !== undefined && <Notice variant="success">{notice.message}</Notice>}
    </div>
  );
}

/** Liste des audits (spec 5.1, §6.1 ; UI.1, §5.3 ; UI.3, §5.3). */
export default async function AuditsPage({ searchParams }: Readonly<Props>) {
  const notice = getFlash<ListNotice>((await searchParams)[LIST_NOTICE_PARAM]);
  const state = getDataState();
  if (state.kind !== 'ready') {
    return (
      <>
        <PageHeader title="Audits" />
        <DataStateNotice state={state} />
      </>
    );
  }
  const audits = listAudits(state.context);
  if (audits.length === 0) {
    return (
      <>
        <PageHeader title="Audits" />
        <ListMessage notice={notice} />
        <NoAuditsNotice />
      </>
    );
  }
  return (
    <>
      <PageHeader
        title="Audits"
        actions={
          <ButtonLink href={NEW_AUDIT_HREF} variant="primary">
            Nouvel audit
          </ButtonLink>
        }
      >
        <p>{auditListSummary(audits)}</p>
      </PageHeader>
      <ListMessage notice={notice} />
      <AuditTable audits={audits} />
    </>
  );
}

/** « date · auditeur · pages », l'auditeur omis s'il est inconnu. */
const detailsOf = (audit: AuditListItem): string =>
  [audit.dateLabel, audit.auditor, audit.pagesLabel].filter((part) => part !== null).join(' · ');

function AuditTable({ audits }: Readonly<{ audits: AuditListItem[] }>) {
  return (
    <DataTable
      caption="Audits enregistrés"
      stackOnNarrow
      columns={[
        { key: 'title', header: 'Audit' },
        { key: 'status', header: 'État' },
        { key: 'progress', header: 'Avancement' },
        { key: 'rate', header: 'Taux' },
      ]}
      rows={audits.map((audit) => ({
        key: audit.id,
        header: (
          <>
            <a href={audit.href}>{audit.title}</a> <SecondaryLine>{detailsOf(audit)}</SecondaryLine>
          </>
        ),
        cells: [
          <AuditStatusTag key="status" status={audit.status} label={audit.statusLabel} />,
          <>
            {audit.progress.total > 0 && (
              <ProgressBar value={audit.progress.decided} max={audit.progress.total} />
            )}
            {audit.progress.label}
          </>,
          <>
            <strong>{audit.rateLabel}</strong>
            {audit.levelLabel !== null && (
              <>
                {' '}
                <SecondaryLine>{audit.levelLabel}</SecondaryLine>
              </>
            )}
          </>,
        ],
      }))}
    />
  );
}
