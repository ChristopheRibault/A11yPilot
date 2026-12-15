import type { StatementAudit } from './audit.ts';
import type { StatementFields } from './fields.ts';

// Saisie et audit d'exemple de la déclaration (spec 5.6, §7) : organisme et site inventés.

/** Saisie complète, toutes rubriques remplies. */
export function statementFieldsFixture(overrides: Partial<StatementFields> = {}): StatementFields {
  return {
    organisation: 'La Ville des Tilleuls',
    siteName: 'Médiathèque des Tilleuls',
    siteUrl: 'https://exemple.fr/',
    strategyUrl: 'https://exemple.fr/schema',
    achievementsUrl: 'https://exemple.fr/bilan',
    actionPlanUrl: 'https://exemple.fr/plan-action',
    auditedBy: 'external',
    auditCompany: 'l’association Accès Pluriel',
    establishedOn: '2026-12-15',
    updatedOn: '2027-01-01',
    disproportionateBurden: ['Comptes rendus numérisés avant 2010.'],
    outOfScope: ['Carte du réseau de bus.', 'Vidéos publiées avant 2020.'],
    technologies: ['HTML5', 'CSS'],
    testEnvironments: ['Firefox et NVDA', 'Safari et VoiceOver'],
    tools: ['A11Y Auditor 1.2.3'],
    contactEmail: 'accessibilite@exemple.fr',
    contactFormUrl: 'https://exemple.fr/contact',
    ...overrides,
  };
}

/** Champs obligatoires seulement. */
export function requiredFieldsFixture(overrides: Partial<StatementFields> = {}): StatementFields {
  return statementFieldsFixture({
    strategyUrl: '',
    achievementsUrl: '',
    actionPlanUrl: '',
    auditedBy: 'internal',
    auditCompany: '',
    updatedOn: '',
    disproportionateBurden: [],
    outOfScope: [],
    tools: [],
    contactFormUrl: '',
    ...overrides,
  });
}

/** Audit partiellement conforme : deux critères non conformes, deux pages. */
export function statementAuditFixture(overrides: Partial<StatementAudit> = {}): StatementAudit {
  return {
    rgaaVersion: '4.1.2',
    level: 'partielle',
    globalRate: 0.875,
    averageRate: 0.928,
    failures: [
      {
        criterion: '1.1',
        title: 'Chaque image porteuse d’information a-t-elle une alternative textuelle ?',
        descriptions: ['Logo sans alternative textuelle.', 'Plan d’accès sans alternative.'],
      },
      {
        criterion: '8.6',
        title: 'Pour chaque page web ayant un titre de page, ce titre est-il pertinent ?',
        descriptions: [],
      },
    ],
    pages: [
      { title: 'Accueil', url: 'https://exemple.fr/' },
      { title: null, url: 'https://exemple.fr/contact' },
    ],
    ...overrides,
  };
}
