import type { EvidenceView, GroupedFindingView } from '../../../server/services/index.ts';
import { LabelledValue, SeparatedList } from '../../../ui/index.ts';

// Détail des constats d'une règle (spec 5.4, §3 ; UI.7, §3.3) : chaque constat avec toutes ses
// preuves, sans répéter ce que la carte de la règle dit déjà. Un extrait HTML vient du site audité :
// il est affiché comme texte (React l'échappe), jamais inséré comme HTML.

/** Bloc repliable « Détail des n constats », fermé par défaut. */
export function FindingDetails({
  findings,
  open = false,
}: Readonly<{ findings: GroupedFindingView[]; open?: boolean }>) {
  const summary =
    findings.length === 1 ? 'Détail du constat' : `Détail des ${findings.length} constats`;
  return (
    <details open={open}>
      <summary>{summary}</summary>
      <SeparatedList>
        {findings.map((finding, index) => (
          // Constats enregistrés, affichés dans leur ordre : le rang suffit.
          <li key={index}>
            <FindingHeading finding={finding} />
            {finding.recommendation !== null && <p>Recommandation : {finding.recommendation}</p>}
            {finding.help !== null && (
              <p>
                <a href={finding.help.href}>{finding.help.label}</a>
              </p>
            )}
            {finding.evidence.map((evidence, rank) => (
              // Preuves d'un constat enregistré : le rang suffit.
              <Evidence key={rank} evidence={evidence} />
            ))}
          </li>
        ))}
      </SeparatedList>
    </details>
  );
}

/** « À vérifier · Test 1.1.1 · Autre message » : ce qui est propre au constat ; rien sinon. */
function FindingHeading({ finding }: Readonly<{ finding: GroupedFindingView }>) {
  const parts = [finding.levelLabel, finding.test, finding.message].filter((part) => part !== null);
  if (parts.length === 0) return null;
  return (
    <p>
      <strong>{parts.join(' · ')}</strong>
    </p>
  );
}

function Evidence({ evidence }: Readonly<{ evidence: EvidenceView }>) {
  switch (evidence.kind) {
    case 'element':
      return (
        <LabelledValue label="Élément">
          <code>{evidence.selector}</code>
          {evidence.html !== null && <pre>{evidence.html}</pre>}
        </LabelledValue>
      );
    case 'excerpt':
      return <LabelledValue label={evidence.label}>{evidence.value}</LabelledValue>;
    case 'measure':
      return <LabelledValue label="Mesure">{evidence.text}</LabelledValue>;
    case 'screenshot':
      return (
        <a href={evidence.href}>
          {/* eslint-disable-next-line @next/next/no-img-element -- fichier servi par l'application, sans optimisation d'images */}
          <img src={evidence.href} alt={evidence.alt} />
        </a>
      );
  }
}
