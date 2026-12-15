import type { Metadata } from 'next';
import { EmptyState, PageHeader } from '../ui/index.ts';
import { AUDIT_LIST_LINK } from './_components/DataStateNotice.tsx';

export const metadata: Metadata = { title: { absolute: 'Page introuvable – A11Y Auditor' } };

/** Adresse inconnue de l'application. */
export default function NotFound() {
  return (
    <>
      <PageHeader title="Page introuvable" />
      <EmptyState action={AUDIT_LIST_LINK}>
        <p>Cette adresse ne correspond à aucun écran de l’application.</p>
      </EmptyState>
    </>
  );
}
