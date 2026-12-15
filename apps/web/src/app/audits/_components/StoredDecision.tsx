import type { CriterionScreen } from '../../../server/services/index.ts';
import { Card, FinalStatusTag } from '../../../ui/index.ts';

/**
 * Décision enregistrée d'un critère (spec UI.6, §3.9) : seule visible en lecture seule, ou à comparer
 * à la saisie en cas de conflit entre deux onglets (`warn`).
 */
export function StoredDecision({
  id,
  title,
  screen,
  warn = false,
}: Readonly<{ id: string; title: string; screen: CriterionScreen; warn?: boolean }>) {
  const { finalStatus, comment, nonConformities } = screen.stored;
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <Card {...(warn ? { tone: 'warning' as const } : {})}>
        <p>
          Statut : <FinalStatusTag status={finalStatus} />
        </p>
        <p>Commentaire : {comment ?? 'aucun'}</p>
        <h3>Non-conformités</h3>
        {nonConformities.length === 0 ? (
          <p>Aucune.</p>
        ) : (
          <ol>
            {nonConformities.map((nc, index) => (
              // Liste figée, affichée telle quelle : le rang suffit.
              <li key={index}>
                <p>{nc.description}</p>
                {nc.recommendation !== null && <p>Recommandation : {nc.recommendation}</p>}
                <p>
                  Impact : {nc.impactLabel ?? 'non précisé'}
                  {nc.quickWin && ' · Facile à corriger'}
                </p>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </section>
  );
}
