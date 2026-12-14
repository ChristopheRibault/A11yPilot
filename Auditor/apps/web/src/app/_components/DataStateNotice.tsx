import type { DataState } from '../../server/context.ts';
import { ButtonLink, EmptyState } from '../../ui/index.ts';

/** Création d'un audit (spec 5.2, §6.1). */
export const NEW_AUDIT_HREF = '/audits/nouveau';

/** Bouton principal des états vides (spec UI.1, §5.3). */
const CREATE_AUDIT = (
  <ButtonLink href={NEW_AUDIT_HREF} variant="primary">
    Créer un audit
  </ButtonLink>
);

/** Base lisible mais sans audit (spec UI.1, §5.3). */
export function NoAuditsNotice() {
  return (
    <EmptyState title="Aucun audit enregistré" action={CREATE_AUDIT}>
      <p>
        Créez un audit ici, ou lancez-en un avec la CLI et l’option <code>--data</code> pour
        l’enregistrer ici.
      </p>
    </EmptyState>
  );
}

/** Écran des états sans base lisible (spec 5.1, §5 ; UI.1, §5.3). */
export function DataStateNotice({
  state,
}: Readonly<{ state: Exclude<DataState, { kind: 'ready' }> }>) {
  switch (state.kind) {
    case 'not-configured':
      return (
        <EmptyState title="Dossier de données non configuré" tone="warning">
          <p>
            L’application lit les audits dans le dossier donné par la variable d’environnement{' '}
            <code>A11Y_DATA_DIR</code> (fichier <code>.env</code> à la racine du projet, ou
            environnement du terminal). Indiquez-y le dossier passé à la CLI par <code>--data</code>
            , puis relancez l’application :
          </p>
          <pre>
            <code>A11Y_DATA_DIR=~/audits pnpm web</code>
          </pre>
        </EmptyState>
      );
    case 'no-database':
      return (
        <EmptyState title="Aucun audit enregistré" action={CREATE_AUDIT}>
          <p>
            Le dossier de données <code>{state.dataDir}</code> ne contient pas encore de base. Créez
            un audit ici : la base sera créée avec lui. Ou lancez un audit avec la CLI pour
            l’enregistrer :
          </p>
          <pre>
            <code>pnpm a11y-audit https://exemple.fr/ --data {state.dataDir}</code>
          </pre>
        </EmptyState>
      );
    case 'error':
      return (
        <EmptyState title="Base d’audits illisible" tone="error">
          <p>{state.message}</p>
        </EmptyState>
      );
  }
}
