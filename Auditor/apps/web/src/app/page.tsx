import type { Metadata } from 'next';
import { getDataState } from '../server/context.ts';
import { auditListSummary, listAudits, type AuditListItem } from '../server/services/index.ts';
import { ButtonLink, DataTable, PageHeader, ProgressBar, SecondaryLine } from '../ui/index.ts';
import { AuditStatusTag } from './_components/AuditStatusTag.tsx';
import { DataStateNotice, NEW_AUDIT_HREF, NoAuditsNotice } from './_components/DataStateNotice.tsx';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: { absolute: 'Audits – A11Y Auditor' } };

/** Liste des audits (spec 5.1, §6.1 ; UI.1, §5.3). */
export default function AuditsPage() {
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
