import type { ReactNode } from 'react';
import type { DataErrorCause, DataState } from '../../server/context.ts';
import { ButtonLink, EmptyState } from '../../ui/index.ts';

/** Liste des audits, seule issue de la plupart des pages d'état (spec UI.9, §3.2). */
export const AUDIT_LIST_HREF = '/';
export const AUDIT_LIST_LINK = <ButtonLink href={AUDIT_LIST_HREF}>Liste des audits</ButtonLink>;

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

/** Base inutilisable (spec UI.9, §3.3) : ce qui se passe et quoi faire, par cause. */
const ERRORS: Readonly<
  Record<
    DataErrorCause,
    { title: string; tone: 'warning' | 'error'; advice: ReactNode; action?: ReactNode }
  >
> = {
  version: {
    title: 'Base créée par une version plus récente',
    tone: 'warning',
    advice: (
      <p>
        Cette base a été enregistrée par une version plus récente d’A11Y Auditor. Mettez l’outil à
        jour, puis relancez l’application. La base n’a pas été modifiée.
      </p>
    ),
  },
  unreadable: {
    title: 'Base d’audits illisible',
    tone: 'error',
    advice: (
      <p>
        Le fichier de la base ne peut pas être ouvert. Vérifiez le dossier de données et ses droits
        d’accès ; si le fichier est abîmé, remettez une sauvegarde à sa place.
      </p>
    ),
  },
  corrupt: {
    title: 'Audit illisible',
    tone: 'error',
    advice: (
      <p>
        Les données de cet audit ont sans doute été modifiées hors de l’outil. Les autres audits
        restent consultables.
      </p>
    ),
    action: AUDIT_LIST_LINK,
  },
};

/** Écran des états sans base lisible (spec 5.1, §5 ; UI.1, §5.3 ; UI.9, §3.3 et §3.4). */
export function DataStateNotice({
  state,
}: Readonly<{ state: Exclude<DataState, { kind: 'ready' }> }>) {
  switch (state.kind) {
    case 'not-configured':
      return (
        <EmptyState title="Dossier de données non configuré" tone="warning">
          <p>L’application ne sait pas où enregistrer les audits. Pour le lui indiquer :</p>
          <ol>
            <li>
              Ajoutez cette ligne au fichier <code>.env</code> du projet, avec le chemin complet du
              dossier (celui passé à la CLI par <code>--data</code>, si vous en avez un) :
              <pre>
                <code>A11Y_DATA_DIR=/chemin/vers/mes-audits</code>
              </pre>
            </li>
            <li>
              Relancez l’application :
              <pre>
                <code>pnpm web</code>
              </pre>
            </li>
          </ol>
        </EmptyState>
      );
    case 'no-database':
      return (
        <EmptyState title="Aucun audit enregistré">
          <p>
            Le dossier de données <code>{state.dataDir}</code> ne contient pas encore de base. Elle
            sera créée avec votre premier audit.
          </p>
          <p>{CREATE_AUDIT}</p>
          <details>
            <summary>Ou avec la ligne de commande</summary>
            <pre>
              <code>pnpm a11y-audit https://exemple.fr/ --data {state.dataDir}</code>
            </pre>
          </details>
        </EmptyState>
      );
    case 'error': {
      const { title, tone, advice, action } = ERRORS[state.cause];
      return (
        <EmptyState title={title} tone={tone} {...(action === undefined ? {} : { action })}>
          {advice}
          <details>
            <summary>Détail technique</summary>
            <p>{state.message}</p>
          </details>
        </EmptyState>
      );
    }
  }
}
