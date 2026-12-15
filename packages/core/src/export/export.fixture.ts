import type { RgaaReferential } from '../referential/index.ts';
import type { AuditReport, AuditReportCriterion, AuditReportPage } from '../store/types.ts';
import { rateExampleStatuses } from '../store/sample-audit.fixture.ts';

// Rapports d'exemple des exports (spec 5.7, §8) : site et personnes inventés.

type AuditedPage = Extract<AuditReportPage, { audited: true }>;

/** Page auditée : statut de chaque critère donné par `statusOf` (défaut : conforme). */
export function reportPageFixture(
  referential: RgaaReferential,
  overrides: Partial<Omit<AuditedPage, 'audited'>> = {},
  statusOf: (criterion: string) => AuditReportCriterion['finalStatus'] = () => 'C',
): AuditedPage {
  return {
    id: 'page-1',
    planned: { url: 'https://exemple.fr/', label: 'Accueil' },
    audited: true,
    finalUrl: 'https://exemple.fr/',
    title: 'Accueil',
    criteria: referential.criteria.map(({ id }) => ({
      criterion: id,
      finalStatus: statusOf(id),
      comment: null,
      nonConformities: [],
      attachments: [],
    })),
    ...overrides,
  };
}

/**
 * Audit terminé le 15 décembre 2026 à 0 h 30, heure de Paris, aux statuts de l'exemple de la spec 5.5 :
 * page 1 « Accueil », page 2 non auditable « Absente », page 3 sans titre (redirigée).
 */
export function auditReportFixture(
  referential: RgaaReferential,
  overrides: Partial<AuditReport> = {},
): AuditReport {
  const statuses = rateExampleStatuses(referential);
  return {
    id: '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a',
    name: 'Médiathèque des Tilleuls',
    auditor: 'Camille',
    createdAt: '2026-12-10T10:00:00.000Z',
    finishedAt: '2026-12-14T23:30:00.000Z',
    status: 'done',
    rgaaVersion: '4.1.2',
    engine: { name: '@a11y-auditor/core', version: '1.2.3' },
    pages: [
      reportPageFixture(referential, {}, (id) => statuses['page-1'][id] ?? null),
      {
        id: 'page-2',
        planned: { url: 'https://exemple.fr/absente', label: 'Absente' },
        audited: false,
        error: { kind: 'http_status', status: 404, message: 'Réponse HTTP 404.' },
      },
      reportPageFixture(
        referential,
        {
          id: 'page-3',
          planned: { url: 'https://exemple.fr/contact?x=1' },
          finalUrl: 'https://exemple.fr/contact',
          title: null,
        },
        (id) => statuses['page-3'][id] ?? null,
      ),
    ],
    ...overrides,
  };
}

/** `count` pages auditées, toutes conformes : `https://exemple.fr/page-1`… */
export function reportPagesFixture(referential: RgaaReferential, count: number): AuditedPage[] {
  return Array.from({ length: count }, (_, index) => {
    const url = `https://exemple.fr/page-${index + 1}`;
    return reportPageFixture(referential, {
      id: `page-${index + 1}`,
      planned: { url, label: `Titre ${index + 1}` },
      finalUrl: url,
    });
  });
}
