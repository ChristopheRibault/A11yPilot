import type { ReactNode } from 'react';
import { assertAuditExists } from '../../../../server/services/index.ts';
import { loadAudit } from '../../_components/load.ts';

interface Props {
  children: ReactNode;
  params: Promise<{ id: string }>;
}

/**
 * Audit inconnu : l'écran « Audit introuvable » du segment parent s'affiche, au lieu de « Page ou
 * critère introuvable » (spec UI.9, §5). Next ne transmet rien à `not-found.tsx` : c'est le segment qui
 * lève l'erreur qui choisit l'écran.
 */
export default async function AuditPagesLayout({ children, params }: Readonly<Props>) {
  const { id } = await params;
  loadAudit((ctx) => assertAuditExists(ctx, id));
  return children;
}
