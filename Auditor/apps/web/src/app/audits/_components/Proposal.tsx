import {
  FINAL_STATUS_LABELS,
  REVIEW_INTENTS,
  type CriterionScreen,
  type FindingGroup,
} from '../../../server/services/index.ts';
import {
  Button,
  Card,
  CardGrid,
  Notice,
  SecondaryLine,
  StatusTag,
  Tag,
  type TagTone,
} from '../../../ui/index.ts';
import { FindingDetails } from './FindingDetails.tsx';

// Proposition de l'outil (spec 5.3, §3 ; UI.6, §3.3) : statut proposé, puis une carte par règle.

const LEVELS: Readonly<Record<FindingGroup['level'], { label: string; tone: TagTone }>> = {
  certain: { label: 'Certain', tone: 'danger' },
  review: { label: 'À vérifier', tone: 'warning' },
  ai: { label: 'Proposition de l’IA', tone: 'info' },
};

export function Proposal({ screen }: Readonly<{ screen: CriterionScreen }>) {
  const { proposal } = screen;
  return (
    <section aria-labelledby="proposition">
      <h2 id="proposition">Proposition de l’outil</h2>
      <Card>
        <p>
          <StatusTag status={proposal.status} />{' '}
          <SecondaryLine>
            {proposal.coveredBy.length === 0
              ? 'Aucun détecteur ne couvre ce critère.'
              : `Vérifié par : ${proposal.coveredBy.join(', ')}.`}
            {proposal.notApplicableBy.length > 0 &&
              ` Non applicable proposé par : ${proposal.notApplicableBy.join(', ')}.`}
          </SecondaryLine>
        </p>
        {proposal.failedDetectors.length > 0 && (
          <Notice variant="warning">
            <p>Détecteurs en échec : {proposal.failedDetectors.join(', ')}.</p>
          </Notice>
        )}
        {screen.editable && proposal.proposedFinal !== null && (
          <div>
            <Button type="submit" name="intent" value={REVIEW_INTENTS.takeProposal}>
              Reprendre la proposition
            </Button>{' '}
            <SecondaryLine>
              Préremplit la saisie (statut « {FINAL_STATUS_LABELS[proposal.proposedFinal]} »
              {proposal.proposedFinal === 'NC' && ' et non-conformités rédigées'}) ; rien n’est
              enregistré avant « Enregistrer ».
            </SecondaryLine>
          </div>
        )}
      </Card>
      <h3>Constats</h3>
      {proposal.groups.length === 0 ? (
        <p>Aucun constat pour ce critère.</p>
      ) : (
        <CardGrid as="ul" layout="stack">
          {proposal.groups.map((group) => (
            <FindingGroupCard key={group.source} group={group} editable={screen.editable} />
          ))}
        </CardGrid>
      )}
    </section>
  );
}

function FindingGroupCard({
  group,
  editable,
}: Readonly<{ group: CriterionScreen['proposal']['groups'][number]; editable: boolean }>) {
  const level = LEVELS[group.level];
  return (
    <Card as="li">
      <div>
        <Tag tone={level.tone}>{level.label}</Tag>{' '}
        <p>
          <strong>{group.message}</strong>
          {group.count > 1 && ` (${group.count} constats)`}
        </p>
        <SecondaryLine>Règle {group.source}</SecondaryLine>
      </div>
      {group.recommendation !== null && <p>{group.recommendation}</p>}
      {group.selectors.length > 0 && (
        <ul aria-label="Éléments concernés">
          {group.selectors.map((selector) => (
            <li key={selector}>
              <code>{selector}</code>
            </li>
          ))}
        </ul>
      )}
      <FindingDetails findings={group.findings} />
      {editable && (
        <Button type="submit" name="intent" value={`${REVIEW_INTENTS.takeFinding}${group.source}`}>
          Reprendre comme non-conformité
        </Button>
      )}
    </Card>
  );
}
