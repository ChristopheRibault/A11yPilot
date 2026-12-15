import { Breadcrumb, PageHeader } from '../../../ui/index.ts';
import { DataStateNotice } from '../../_components/DataStateNotice.tsx';
import type { Unavailable } from './load.ts';
import { AUDIT_LIST_HREF } from '../../../paths.ts';

/** Écran d'un audit sans base utilisable (spec UI.9, §3.4) : fil d'Ariane, titre, explication. */
export function UnavailableScreen({
  title,
  state,
}: Readonly<{ title: string; state: Unavailable }>) {
  return (
    <>
      <Breadcrumb items={[{ label: 'Audits', href: AUDIT_LIST_HREF }, { label: title }]} />
      <PageHeader title={title} />
      <DataStateNotice state={state} />
    </>
  );
}
