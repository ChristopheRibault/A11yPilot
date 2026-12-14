import type { EvidenceView, FindingView } from '../../../server/services/index.ts';

// Détail des constats (spec 5.4, §3) : chaque constat avec toutes ses preuves. Un extrait HTML vient
// du site audité : il est affiché comme texte (React l'échappe), jamais inséré comme HTML.

/** Bloc repliable « Détail des n constats », fermé par défaut. */
export function FindingDetails({ findings }: Readonly<{ findings: FindingView[] }>) {
  const summary =
    findings.length === 1 ? 'Détail du constat' : `Détail des ${findings.length} constats`;
  return (
    <details>
      <summary>{summary}</summary>
      <FindingList findings={findings} />
    </details>
  );
}

export function FindingList({ findings }: Readonly<{ findings: FindingView[] }>) {
  return (
    <ol>
      {findings.map((finding, index) => (
        // Constats enregistrés, affichés dans leur ordre : le rang suffit.
        <li key={index}>
          <p>
            <strong>{finding.levelLabel}</strong>
            {finding.test !== null && ` (${finding.test})`} : {finding.message}
          </p>
          {finding.recommendation !== null && <p>Recommandation : {finding.recommendation}</p>}
          {finding.help !== null && (
            <p>
              <a href={finding.help.href}>{finding.help.label}</a>
            </p>
          )}
          <ul>
            {finding.evidence.map((evidence, rank) => (
              // Preuves d'un constat enregistré : le rang suffit.
              <li key={rank}>
                <Evidence evidence={evidence} />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function Evidence({ evidence }: Readonly<{ evidence: EvidenceView }>) {
  switch (evidence.kind) {
    case 'element':
      return (
        <>
          Élément : <code>{evidence.selector}</code>
          {evidence.html !== null && <pre>{evidence.html}</pre>}
        </>
      );
    case 'excerpt':
      return (
        <>
          {evidence.label} : {evidence.value}
        </>
      );
    case 'measure':
      return <>Mesure : {evidence.text}</>;
    case 'screenshot':
      return (
        <a href={evidence.href}>
          {/* eslint-disable-next-line @next/next/no-img-element -- fichier servi par l'application, sans optimisation d'images */}
          <img src={evidence.href} alt={evidence.alt} />
        </a>
      );
  }
}
