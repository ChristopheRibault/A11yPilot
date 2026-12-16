import type { Metadata } from 'next';
import { HOME_HREF } from '../paths.ts';
import { ButtonLink, EmptyState, PageHeader } from '../ui/index.ts';

export const metadata: Metadata = { title: { absolute: 'Page introuvable – AllyTandem' } };

/** Adresse inconnue de l'application. */
export default function NotFound() {
  return (
    <>
      <PageHeader title="Page introuvable" />
      <EmptyState action={<ButtonLink href={HOME_HREF}>Accueil</ButtonLink>}>
        <p>Cette adresse ne correspond à aucun écran de l’application.</p>
      </EmptyState>
    </>
  );
}
