// Point d'entrée léger (`@a11y-auditor/core/store`, spec 5.1) : base des audits, référentiel, libellés,
// sans navigateur ni détecteurs ni modèle de langage.
// Étape 5.2 : identité du moteur, à déplacer depuis le point d'entrée complet (tests rouges en attendant).
export { engine } from '../engine-identity.ts';
export * from './sqlite-repository.ts';
export * from './types.ts';
export * from '../referential/index.ts';
export * from '../report/labels.ts';
export * from '../report/format.ts';
export * from '../report/report-view.ts';
export * from './attachment-files.ts';
export * from '../artifacts/index.ts';
export type { ReportAi } from '../report/json-report.ts';
export type { CriterionVerdict, PageAggregation } from '../aggregate/index.ts';
export type {
  SampleAggregation,
  AuditPlan,
  SampleAudit,
  SampleVerdict,
  PlannedPage,
  PageType,
} from '../sample/index.ts';
export { PAGE_TYPES, pageIdOf } from '../sample/plan.ts';
export type {
  DetectorRun,
  Finding,
  Level,
  Evidence,
  ProposedStatus,
  CriterionId,
} from '../model/index.ts';
// Étape 5.5 : taux de conformité (calcul pur, sans dépendance).
export * from '../rate/index.ts';
// Étape 5.6 : déclaration d'accessibilité (calcul pur, sans dépendance).
export * from '../statement/index.ts';
// Étape 5.7 : exports (grille officielle), sans dépendance.
export * from '../export/index.ts';
