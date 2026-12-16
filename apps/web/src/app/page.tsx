import type { Metadata } from 'next';
import { AUDIT_LIST_HREF, NEW_AUDIT_HREF, REPOSITORY_HREF } from '../paths.ts';
import { coverageSummary, quoted, type CoverageSummary } from '../server/services/index.ts';
import {
  ButtonLink,
  Card,
  CardGrid,
  DataTable,
  Disclosure,
  KeyFigure,
  Notice,
  PageHeader,
  StepList,
  type Step,
} from '../ui/index.ts';

export const metadata: Metadata = {
  title: { absolute: 'AllyTandem : préparer un audit RGAA' },
};

/** Guillemets à espaces insécables : jamais seuls en début ou en fin de ligne. */
const NOT_EVALUATED = `Un critère que l’outil n’a pas pu examiner est affiché ${quoted('non évalué')}, jamais ${quoted('conforme')}.`;

/** Le parcours d'un audit (spec UI.10, §4.3). */
const STEPS: readonly Step[] = [
  {
    title: 'Choisir les pages',
    text: 'Indiquez les adresses à auditer : une seule page, ou un échantillon de pages d’un même site.',
  },
  {
    title: 'Lancer l’analyse',
    text: 'Chaque page est ouverte dans un navigateur et examinée : code, contrastes, parcours au clavier, texte agrandi, petit écran… L’avancement s’affiche en direct.',
  },
  {
    title: 'Lire les propositions',
    text: 'Chaque critère reçoit un statut proposé, avec les constats et leurs preuves : éléments concernés, extraits de code, mesures, captures.',
  },
  {
    title: 'Décider',
    text: 'Pour chaque critère, reprenez la proposition ou corrigez-la, puis décrivez les non-conformités. Chaque décision est gardée dans un journal.',
  },
  {
    title: 'Conclure',
    text: 'Une fois tous les critères décidés, obtenez le taux de conformité, le rapport, la grille d’audit officielle et un brouillon de déclaration d’accessibilité. Ils reposent sur vos décisions, jamais sur les propositions de l’outil.',
  },
];

/**
 * Page d'accueil (spec UI.10) : la même pour tous. Elle ne lit ni la base ni la configuration, et Next
 * la produit à la construction.
 */
export default function HomePage() {
  return (
    <>
      <PageHeader
        title="Préparez vos audits RGAA, gardez la décision"
        lead="AllyTandem analyse les pages d’un site, rattache chaque constat à un critère du RGAA 4.1.2 avec sa preuve, et propose un statut pour préremplir la grille d’audit. L’auditeur relit, corrige et décide."
        actions={
          <>
            <ButtonLink href={AUDIT_LIST_HREF} variant="primary">
              Voir les audits
            </ButtonLink>
            <ButtonLink href={NEW_AUDIT_HREF}>Nouvel audit</ButtonLink>
          </>
        }
      />
      <Notice>
        <p>
          <strong>Ce n’est pas un audit officiel.</strong> Une grande partie des critères ne peut
          pas être évaluée automatiquement. {NOT_EVALUATED}
        </p>
      </Notice>
      <section aria-labelledby="etapes">
        <h2 id="etapes">Comment ça marche</h2>
        <StepList steps={STEPS} />
      </section>
      <Coverage summary={coverageSummary()} />
      <section aria-labelledby="ia">
        <h2 id="ia">La place de l’IA</h2>
        <p>
          Un modèle de langage peut juger la pertinence des alternatives d’images, des intitulés de
          liens, du titre de page et des étiquettes de champs. Ses avis sont toujours des
          propositions à vérifier.
        </p>
        <p>
          Seuls de courts extraits lui sont envoyés, avec leur contexte proche : jamais la page
          entière ni les valeurs saisies dans les champs.
        </p>
        <p>
          L’IA est facultative : elle ne sert que si un fournisseur est configuré, et vous pouvez la
          désactiver pour chaque audit.
        </p>
      </section>
      <section aria-labelledby="publics">
        <h2 id="publics">Pour qui ?</h2>
        <CardGrid>
          <Card>
            <h3>Auditeurs</h3>
            <p>Gagnez du temps sur la grille, avec les preuves sous la main.</p>
          </Card>
          <Card>
            <h3>Développeurs</h3>
            <p>Lancez le même moteur en ligne de commande ou en intégration continue.</p>
            <p>
              <a href={REPOSITORY_HREF}>Documentation sur GitHub</a>
            </p>
          </Card>
        </CardGrid>
      </section>
    </>
  );
}

const idsLabel = (ids: readonly string[]): string => (ids.length === 0 ? '—' : ids.join(', '));

/** Ce que l'outil vérifie (spec UI.10, §4.4) : décomptes, puis critères par thématique, repliés. */
function Coverage({ summary: { counts, themes } }: Readonly<{ summary: CoverageSummary }>) {
  return (
    <section aria-labelledby="couverture">
      <h2 id="couverture">Ce que l’outil vérifie</h2>
      <KeyFigure>{`${counts.covered} critères sur ${counts.total}`}</KeyFigure>
      <ul>
        <li>{`${counts.automatic} par des contrôles automatiques`}</li>
        <li>{`${counts.ai} par l’IA, si elle est configurée`}</li>
        <li>{`${counts.sample} en comparant les pages d’un échantillon`}</li>
      </ul>
      <p>{`Les ${counts.manual} autres se vérifient à la main, dans la même grille.`}</p>
      <p>
        Un critère examiné par l’outil n’est pas forcément vérifié en entier : aucun problème
        détecté ne veut pas dire conforme.
      </p>
      <Disclosure
        id="thematiques"
        title="Détail par thématique"
        detail={`${themes.length} thématiques`}
      >
        <DataTable
          caption="Critères par thématique et mode de vérification"
          hiddenCaption
          stackOnNarrow
          columns={[
            { key: 'theme', header: 'Thématique' },
            { key: 'automatic', header: 'Automatique' },
            { key: 'ai', header: 'IA' },
            { key: 'sample', header: 'Entre pages' },
            { key: 'manual', header: 'À la main' },
          ]}
          rows={themes.map((theme) => ({
            key: theme.title,
            header: theme.title,
            cells: [theme.automatic, theme.ai, theme.sample, theme.manual].map(idsLabel),
          }))}
        />
      </Disclosure>
    </section>
  );
}
