import type { Metadata } from 'next';
import type { FinalStatus, SampleCriterionStatus, UserImpact } from '@allytandem/core/store';
import {
  getExportScreen,
  getReportScreen,
  quoted,
  reviewPaths,
  type ExportScreen,
  type ReportFailedCriterion,
  type ReportNonConformityView,
  type ReportPageFailures,
  type ReportScreen,
  type ReportTheme,
} from '../../../../server/services/index.ts';
import {
  Breadcrumb,
  ButtonLink,
  Card,
  CardGrid,
  DataTable,
  Disclosure,
  FinalStatusTag,
  KeyFigure,
  LabelledValue,
  Notice,
  PageHeader,
  SecondaryLine,
  SeparatedList,
  Tag,
  TagCounts,
  ThumbnailList,
  type DataTableColumn,
  type TagTone,
} from '../../../../ui/index.ts';
import { AuditStatusTag } from '../../../_components/AuditStatusTag.tsx';
import { loadAudit, loadTitle } from '../../_components/load.ts';
import { UnavailableScreen } from '../../_components/UnavailableScreen.tsx';
import { AUDIT_LIST_HREF } from '../../../../paths.ts';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return {
    title: loadTitle(
      (ctx) => `Rapport d’audit : ${getReportScreen(ctx, id).title}`,
      'Rapport d’audit',
    ),
  };
}

/** Rapport d'audit (spec 5.5, §5.2 ; UI.8) : décisions de l'auditeur seulement. */
export default async function ReportPage({ params }: Readonly<Props>) {
  const { id } = await params;
  const loaded = loadAudit((ctx) => ({
    report: getReportScreen(ctx, id),
    exports: getExportScreen(ctx, id),
  }));
  if (loaded.unavailable !== undefined) {
    return <UnavailableScreen title="Rapport d’audit" state={loaded.unavailable} />;
  }
  const { report, exports } = loaded.value;
  return (
    <>
      <Breadcrumb
        items={[
          { label: 'Audits', href: AUDIT_LIST_HREF },
          { label: report.title, href: report.auditHref },
          { label: 'Rapport d’audit' },
        ]}
      />
      <PageHeader
        title={`Rapport d’audit : ${report.title}`}
        actions={
          <>
            {report.status === 'done' && (
              <ButtonLink href={reviewPaths.statement(id)}>Déclaration d’accessibilité</ButtonLink>
            )}
            <ButtonLink href={report.auditHref}>Retour à l’audit</ButtonLink>
          </>
        }
      >
        <p>
          <AuditStatusTag status={report.status} label={report.statusLabel} />{' '}
          <span>{report.metaLine}</span>
        </p>
      </PageHeader>
      <Summary report={report} />
      <Contents report={report} />
      <Sample report={report} />
      <section aria-labelledby="non-conformites">
        <h2 id="non-conformites">Non-conformités par page</h2>
        {report.failures.map((page) => (
          <PageFailures key={page.id} page={page} />
        ))}
      </section>
      <section aria-labelledby="resultats">
        <h2 id="resultats">Résultats par critère</h2>
        {report.themes.map((theme) => (
          <ThemeResults key={theme.number} theme={theme} />
        ))}
      </section>
      <Exports exports={exports} />
      <p>
        <SecondaryLine>{report.toolLabel}</SecondaryLine>
      </p>
    </>
  );
}

/** Statut sur l'échantillon, affiché comme un statut final de l'auditeur. */
const FINAL_STATUS: Readonly<Record<SampleCriterionStatus, FinalStatus | null>> = {
  validated: 'C',
  not_validated: 'NC',
  not_applicable: 'NA',
  not_tested: null,
};

const IMPACT_TONES: Readonly<Record<UserImpact, TagTone>> = {
  bloquant: 'danger',
  majeur: 'warning',
  mineur: 'neutral',
};

function Summary({ report }: Readonly<{ report: ReportScreen }>) {
  const { rate, nonConformities } = report;
  return (
    <section aria-labelledby="synthese">
      <h2 id="synthese">Synthèse</h2>
      {report.pendingMessage !== null && (
        <Notice>
          <p>{report.pendingMessage}</p>
        </Notice>
      )}
      <CardGrid>
        {rate !== null && (
          <Card as="section" labelledBy="conformite">
            <h3 id="conformite">Conformité</h3>
            {rate.globalLabel !== null && <KeyFigure>{rate.globalLabel}</KeyFigure>}
            {rate.levelLabel !== null && (
              <p>
                <Tag tone="info">{rate.levelLabel}</Tag>
              </p>
            )}
            <p>{rate.sentence}</p>
            {rate.averageLabel !== null && <p>{rate.averageLabel}</p>}
          </Card>
        )}
        <Card as="section" labelledBy="criteres">
          <h3 id="criteres">Critères</h3>
          <TagCounts
            items={report.criteria.map(({ status, count }) => ({
              key: status,
              tag: <FinalStatusTag status={FINAL_STATUS[status]} />,
              count,
            }))}
          />
        </Card>
        <Card as="section" labelledBy="total-non-conformites">
          <h3 id="total-non-conformites">Non-conformités</h3>
          <KeyFigure>{nonConformities.total}</KeyFigure>
          <TagCounts
            items={nonConformities.byImpact.map(({ impact, label, count }) => ({
              key: label,
              tag: <Tag tone={impact === null ? 'neutral' : IMPACT_TONES[impact]}>{label}</Tag>,
              count,
            }))}
          />
          {nonConformities.quickWinLabel !== null && <p>{nonConformities.quickWinLabel}</p>}
        </Card>
      </CardGrid>
      {report.sampleWarning !== null && (
        <Notice variant="warning">
          <p>{report.sampleWarning}</p>
        </Notice>
      )}
    </section>
  );
}

function Contents({ report }: Readonly<{ report: ReportScreen }>) {
  return (
    <nav aria-labelledby="sommaire">
      <h2 id="sommaire">Sommaire</h2>
      <ul>
        <li>
          <a href="#echantillon">Échantillon</a>
        </li>
        <li>
          <a href="#non-conformites">Non-conformités par page</a>
          {report.failures.length > 0 && (
            <ul>
              {report.failures.map((page) => (
                <li key={page.id}>
                  <a href={`#${page.anchor}`}>
                    {page.heading} ({lowerFirst(page.countLabel)})
                  </a>
                </li>
              ))}
            </ul>
          )}
        </li>
        <li>
          <a href="#resultats">Résultats par critère</a>
        </li>
        <li className="no-print">
          <a href="#exports">Exports</a>
        </li>
      </ul>
    </nav>
  );
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

function Sample({ report }: Readonly<{ report: ReportScreen }>) {
  return (
    <section aria-labelledby="echantillon">
      <h2 id="echantillon">Échantillon</h2>
      <DataTable
        caption="Pages de l’échantillon"
        hiddenCaption
        stackOnNarrow
        columns={[
          { key: 'page', header: 'Page' },
          { key: 'type', header: 'Type' },
          { key: 'url', header: 'Adresse' },
          { key: 'rate', header: 'Taux' },
        ]}
        rows={report.pages.map((page) => ({
          key: page.id,
          header: page.heading,
          cells: [page.typeLabel ?? '', page.url, page.rateLabel],
        }))}
      />
    </section>
  );
}

function PageFailures({ page }: Readonly<{ page: ReportPageFailures }>) {
  return (
    <section aria-labelledby={page.anchor}>
      <h3 id={page.anchor}>{page.heading}</h3>
      <p>
        {page.countLabel}
        <SecondaryLine>{page.url}</SecondaryLine>
      </p>
      {page.detailed.length > 0 && (
        <CardGrid as="ul" layout="stack">
          {page.detailed.map((criterion) => (
            <FailedCriterion
              key={criterion.criterion}
              pageLabel={page.shortLabel}
              criterion={criterion}
            />
          ))}
        </CardGrid>
      )}
      {page.undetailed.length > 0 && (
        <p>
          Sans description :{' '}
          {page.undetailed.map((item, index) => (
            <span key={item.criterion}>
              {index > 0 && ', '}
              <a href={item.reviewHref}>{item.criterion}</a>
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

/** Carte d'un critère non conforme : non-conformités, commentaire, images, lien vers la saisie. */
function FailedCriterion({
  pageLabel,
  criterion,
}: Readonly<{ pageLabel: string; criterion: ReportFailedCriterion }>) {
  return (
    <Card as="li">
      <h4>
        Critère {criterion.criterion} : {criterion.title}
      </h4>
      {criterion.nonConformities.length > 0 && (
        <SeparatedList>
          {criterion.nonConformities.map((nc, index) => (
            // Les non-conformités n'ont pas d'identifiant : leur rang en tient lieu.
            <li key={index}>
              <NonConformityItem nc={nc} />
            </li>
          ))}
        </SeparatedList>
      )}
      {criterion.comment !== null && (
        <LabelledValue label="Commentaire de l’auditeur">{criterion.comment}</LabelledValue>
      )}
      {criterion.images.length > 0 && <ThumbnailList images={criterion.images} />}
      <p className="no-print">
        <a href={criterion.reviewHref}>
          Voir la saisie du critère {criterion.criterion} sur la {pageLabel}
        </a>
      </p>
    </Card>
  );
}

const QUICK_WIN = <Tag tone="info">Facile à corriger</Tag>;

function NonConformityItem({ nc }: Readonly<{ nc: ReportNonConformityView }>) {
  return (
    <>
      <p>{nc.description}</p>
      {nc.recommendation !== null && (
        <LabelledValue label="Recommandation">{nc.recommendation}</LabelledValue>
      )}
      {nc.impact === null ? (
        nc.quickWin && <p>{QUICK_WIN}</p>
      ) : (
        <LabelledValue label="Impact">
          <Tag tone={IMPACT_TONES[nc.impact]}>{nc.impactLabel}</Tag> {nc.quickWin && QUICK_WIN}
        </LabelledValue>
      )}
    </>
  );
}

/** Mêmes colonnes dans les treize tableaux (spec UI.8, §3.5) ; « Pages » : celles en défaut. */
const RESULT_COLUMNS: DataTableColumn[] = [
  { key: 'criterion', header: 'Critère', width: '5rem' },
  { key: 'title', header: 'Intitulé', unlabelled: true },
  { key: 'status', header: 'Statut', width: '10rem' },
  { key: 'failed', header: 'Pages', width: '12rem' },
];

function ThemeResults({ theme }: Readonly<{ theme: ReportTheme }>) {
  return (
    <Disclosure
      id={theme.anchor}
      title={`${theme.number}. ${theme.title}`}
      detail={theme.countLabel}
      open={theme.hasFailure}
    >
      <DataTable
        caption={`Résultats de la thématique ${theme.number} : ${theme.title}`}
        hiddenCaption
        stackOnNarrow="medium"
        columns={RESULT_COLUMNS}
        rows={theme.rows.map((row) => ({
          key: row.criterion,
          header: row.criterion,
          cells: [
            row.title,
            <FinalStatusTag key="status" status={FINAL_STATUS[row.status]} />,
            row.failedPages.join(', '),
          ],
        }))}
      />
    </Disclosure>
  );
}

/** Fichiers à télécharger (spec 5.7, §6.1) : sans objet sur papier. */
function Exports({ exports }: Readonly<{ exports: ExportScreen }>) {
  return (
    <section aria-labelledby="exports" className="no-print">
      <h2 id="exports">Exports</h2>
      <p>
        {exports.gridHref !== null && (
          <ButtonLink href={exports.gridHref}>Télécharger la grille d’audit (ODS)</ButtonLink>
        )}{' '}
        <ButtonLink href={exports.reportHref}>Télécharger le rapport (HTML)</ButtonLink>
      </p>
      {exports.gridHref === null ? (
        <p>{exports.gridUnavailable}</p>
      ) : (
        <p>
          Grille remplie à partir du modèle officiel du RGAA 4.1.2 (DINUM, Licence Ouverte 2.0). La
          colonne {quoted('Dérogation')} reste à {quoted('N')} : elle est à compléter à la main.
        </p>
      )}
      <p>Le rapport tient en un seul fichier, images comprises : il se lit sans l’application.</p>
      {exports.pendingNote !== null && <p>{exports.pendingNote}</p>}
    </section>
  );
}
