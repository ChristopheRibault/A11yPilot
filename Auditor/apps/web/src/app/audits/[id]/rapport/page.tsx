import type { Metadata } from 'next';
import {
  getReportScreen,
  type ReportFailedCriterion,
  type ReportPageFailures,
  type ReportScreen,
  type ReportTheme,
} from '../../../../server/services/index.ts';
import { Breadcrumb, DataTable, PageTitle } from '../../../../ui/index.ts';
import { DataStateNotice } from '../../../_components/DataStateNotice.tsx';
import { loadAudit } from '../../_components/load.ts';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string }>;
}

async function load(params: Props['params']) {
  const { id } = await params;
  return loadAudit((ctx) => getReportScreen(ctx, id));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const loaded = await load(params);
  return {
    title:
      loaded.unavailable === undefined
        ? `Rapport d’audit : ${loaded.value.title}`
        : 'Rapport d’audit',
  };
}

/** Rapport d'audit (spec 5.5, §5.2) : décisions de l'auditeur seulement. */
export default async function ReportPage({ params }: Readonly<Props>) {
  const loaded = await load(params);
  if (loaded.unavailable !== undefined) {
    return (
      <>
        <PageTitle>Rapport d’audit</PageTitle>
        <DataStateNotice state={loaded.unavailable} />
      </>
    );
  }
  const report = loaded.value;
  return (
    <>
      <Breadcrumb
        items={[
          { label: 'Audits', href: '/' },
          { label: report.title, href: report.auditHref },
          { label: 'Rapport d’audit' },
        ]}
      />
      <PageTitle>Rapport d’audit : {report.title}</PageTitle>
      <Header report={report} />
      <Summary report={report} />
      <section aria-labelledby="echantillon">
        <h2 id="echantillon">Échantillon</h2>
        <DataTable
          caption="Pages de l’échantillon"
          columns={[
            { key: 'id', header: 'Page' },
            { key: 'title', header: 'Titre' },
            { key: 'type', header: 'Type' },
            { key: 'url', header: 'Adresse' },
            { key: 'rate', header: 'Taux' },
          ]}
          rows={report.pages.map((page) => ({
            key: page.id,
            header: page.id,
            cells: [page.title, page.typeLabel ?? '', page.url, page.rateLabel],
          }))}
        />
      </section>
      <section aria-labelledby="resultats">
        <h2 id="resultats">Résultats par critère</h2>
        {report.themes.map((theme) => (
          <ThemeResults key={theme.number} theme={theme} />
        ))}
      </section>
      <section aria-labelledby="non-conformites">
        <h2 id="non-conformites">Non-conformités par page</h2>
        {report.failures.map((page) => (
          <PageFailures key={page.id} page={page} />
        ))}
      </section>
    </>
  );
}

function Header({ report }: Readonly<{ report: ReportScreen }>) {
  return (
    <>
      <dl>
        {report.auditor !== null && (
          <>
            <dt>Auditeur ou auditrice</dt>
            <dd>{report.auditor}</dd>
          </>
        )}
        <dt>État</dt>
        <dd>{report.statusLabel}</dd>
        {report.finishedLabel !== null && (
          <>
            <dt>Date de fin</dt>
            <dd>{report.finishedLabel}</dd>
          </>
        )}
        <dt>Référentiel</dt>
        <dd>{report.referentialLabel}</dd>
      </dl>
      <p>{report.toolLabel}</p>
    </>
  );
}

function Summary({ report }: Readonly<{ report: ReportScreen }>) {
  const { rate } = report;
  return (
    <section aria-labelledby="synthese">
      <h2 id="synthese">Synthèse</h2>
      {report.pendingMessage !== null && <p>{report.pendingMessage}</p>}
      {rate !== null && (
        <>
          <p>{rate.sentence}</p>
          {rate.levelLabel !== null && <p>Niveau : {rate.levelLabel}</p>}
          {rate.averageLabel !== null && <p>{rate.averageLabel}</p>}
          <ul>
            <li>Critères conformes : {rate.counts.compliant}</li>
            <li>Critères non conformes : {rate.counts.failed}</li>
            <li>Critères non applicables : {rate.counts.notApplicable}</li>
          </ul>
        </>
      )}
      {report.sampleWarning !== null && <p>{report.sampleWarning}</p>}
    </section>
  );
}

function ThemeResults({ theme }: Readonly<{ theme: ReportTheme }>) {
  return (
    <DataTable
      caption={`Résultats de la thématique ${theme.number} : ${theme.title}`}
      columns={[
        { key: 'criterion', header: 'Critère' },
        { key: 'title', header: 'Intitulé' },
        { key: 'status', header: 'Statut' },
        { key: 'failed', header: 'Pages non conformes' },
      ]}
      rows={theme.rows.map((row) => ({
        key: row.criterion,
        header: row.criterion,
        cells: [row.title, row.statusLabel, row.failedPages.join(', ')],
      }))}
    />
  );
}

function PageFailures({ page }: Readonly<{ page: ReportPageFailures }>) {
  const headingId = `non-conformites-${page.id}`;
  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId}>
        {page.id} : {page.title}
      </h3>
      <p>Adresse : {page.url}</p>
      {page.criteria.length === 0 ? (
        <p>Aucun critère non conforme.</p>
      ) : (
        page.criteria.map((criterion) => (
          <FailedCriterion key={criterion.criterion} pageId={page.id} criterion={criterion} />
        ))
      )}
    </section>
  );
}

function FailedCriterion({
  pageId,
  criterion,
}: Readonly<{ pageId: string; criterion: ReportFailedCriterion }>) {
  return (
    <article>
      <h4>
        Critère {criterion.criterion} : {criterion.title}
      </h4>
      {criterion.nonConformities.length === 0 ? (
        <p>Aucune non-conformité décrite.</p>
      ) : (
        <ol>
          {criterion.nonConformities.map((nc, index) => (
            // Les non-conformités n'ont pas d'identifiant : leur rang en tient lieu.
            <li key={index}>
              <p>{nc.description}</p>
              {nc.recommendation !== null && <p>Recommandation : {nc.recommendation}</p>}
              {nc.impactLabel !== null && <p>Impact : {nc.impactLabel}</p>}
              {nc.quickWin && <p>Facile à corriger</p>}
            </li>
          ))}
        </ol>
      )}
      {criterion.comment !== null && <p>Commentaire de l’auditeur : {criterion.comment}</p>}
      {criterion.images.length > 0 && (
        <>
          <p>Images de l’auditeur :</p>
          <ul>
            {criterion.images.map((image) => (
              <li key={image.href}>
                <a href={image.href}>{image.caption}</a>
              </li>
            ))}
          </ul>
        </>
      )}
      <p>
        <a href={criterion.reviewHref}>
          Saisie du critère {criterion.criterion} sur la page {pageId}
        </a>
      </p>
    </article>
  );
}
