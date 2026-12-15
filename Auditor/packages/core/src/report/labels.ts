import type { PageType } from '../sample/index.ts';
import type { AuditStatus, UserImpact } from '../store/types.ts';
import type { ProposedStatus } from '../model/index.ts';

/** Statuts proposés, dans l'ordre d'affichage (du plus grave au moins informatif). */
export const PROPOSED_STATUSES: readonly ProposedStatus[] = [
  'non_conforme',
  'a_verifier',
  'aucun_probleme_detecte',
  'non_applicable',
  'non_evalue',
];

/** Libellés français des statuts proposés, au singulier et au pluriel (CLI, application). */
export const PROPOSED_STATUS_LABELS: Readonly<
  Record<ProposedStatus, { readonly one: string; readonly many: string }>
> = {
  non_conforme: { one: 'Non conforme', many: 'Non conformes' },
  a_verifier: { one: 'À vérifier', many: 'À vérifier' },
  aucun_probleme_detecte: { one: 'Aucun problème détecté', many: 'Aucun problème détecté' },
  non_applicable: { one: 'Non applicable', many: 'Non applicables' },
  non_evalue: { one: 'Non évalué', many: 'Non évalués' },
};

/** États d'un audit enregistré. */
export const AUDIT_STATUS_LABELS: Readonly<Record<AuditStatus, string>> = {
  draft: 'Brouillon',
  running: 'En cours',
  interrupted: 'Interrompu',
  review: 'À relire',
  done: 'Terminé',
};

/** Impact d'une non-conformité sur l'utilisateur. */
export const IMPACT_LABELS: Readonly<Record<UserImpact, string>> = {
  mineur: 'Mineur',
  majeur: 'Majeur',
  bloquant: 'Bloquant',
};

/** Types de page du plan d'audit. */
export const PAGE_TYPE_LABELS: Readonly<Record<PageType, string>> = {
  accueil: 'Accueil',
  contact: 'Contact',
  'mentions-legales': 'Mentions légales',
  accessibilite: 'Accessibilité',
  'plan-du-site': 'Plan du site',
  aide: 'Aide',
  authentification: 'Authentification',
  autre: 'Autre',
};
