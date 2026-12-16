'use client';

import { Button, ButtonLink } from '../ui/Button.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { PageHeader } from '../ui/PageHeader.tsx';
import { AUDIT_LIST_HREF } from '../paths.ts';

const TITLE = 'Une erreur est survenue';

/**
 * Erreur imprévue (spec UI.9, §3.5). Composant client, imposé par Next ; le détail de l'erreur, masqué
 * en production, n'est pas affiché.
 */
export default function UnexpectedError() {
  return (
    <>
      <title>{`${TITLE} – AllyTandem`}</title>
      <PageHeader title={TITLE} />
      <EmptyState
        tone="error"
        action={
          <>
            {/* Nouvelle requête au serveur : l'erreur vient de lui. */}
            <Button type="button" variant="primary" onClick={() => window.location.reload()}>
              Réessayer
            </Button>
            <ButtonLink href={AUDIT_LIST_HREF}>Liste des audits</ButtonLink>
          </>
        }
      >
        <p>
          L’application n’a pas pu afficher cet écran. Ce qui est déjà enregistré est conservé. Le
          détail de l’erreur figure dans le terminal où l’application a été lancée.
        </p>
      </EmptyState>
    </>
  );
}
