import {
  REVIEW_LIMITS,
  USER_IMPACTS,
  type CriterionReview,
  type DecisionOrigin,
  type FinalStatus,
  type NonConformity,
  type UserImpact,
} from '@a11y-auditor/core/store';
import type { FieldError } from './audit-form.ts';

// Formulaire de saisie d'un critère (spec 5.3, §6.3 et §7) : lecture, contrôle, état affiché.

/** Une non-conformité du formulaire, telle que saisie (`nc-<n>-…`). */
export interface NonConformityFields {
  description: string;
  recommendation: string;
  /** `''` (non précisé), `mineur`, `majeur`, `bloquant`. */
  impact: string;
  quickWin: boolean;
  /** `detector/ruleId` d'une non-conformité reprise d'un constat ; `''` sinon. */
  source: string;
}

/** Champs du formulaire d'un critère, tels que saisis. */
export interface ReviewFormFields {
  /** `C`, `NC`, `NA` ou `NT` (non testé). */
  status: string;
  reason: string;
  comment: string;
  /** Révision lue à l'affichage (champ caché). */
  revision: string;
  /** `proposition` si le formulaire vient de « Reprendre la proposition » ; `''` sinon. */
  origin: string;
  nonConformities: NonConformityFields[];
}

/** Saisie contrôlée, prête pour `saveReview`. */
export interface ReviewValues {
  status: FinalStatus | null;
  reason?: string;
  comment: string | null;
  nonConformities: NonConformity[];
  /** Révision lue ; `-1` si le champ est illisible (le dépôt refuse alors l'enregistrement). */
  revision: number;
  origin: DecisionOrigin;
}

export type ReviewFormResult =
  { ok: true; value: ReviewValues } | { ok: false; errors: FieldError[] };

/** Valeur du champ `statut` pour « Non testé ». */
export const NOT_TESTED = 'NT';

/** Valeur du champ caché `origine` après une reprise de la proposition. */
export const PROPOSAL_ORIGIN = 'proposition';

/** Longueur maximale du motif d'un changement de statut (comme le journal, spec 4.3). */
const MAX_REASON_LENGTH = 2000;
const FINAL_STATUSES: readonly FinalStatus[] = ['C', 'NC', 'NA'];
/** Identifiant du premier bouton radio du statut : cible des erreurs du formulaire. */
export const STATUS_FIELD_ID = 'statut-C';

export const IMPACT_LABELS: Readonly<Record<UserImpact, string>> = {
  mineur: 'Mineur',
  majeur: 'Majeur',
  bloquant: 'Bloquant',
};

/** Non-conformité vierge. */
export function blankNonConformity(): NonConformityFields {
  return {
    description: '',
    recommendation: '',
    impact: '',
    quickWin: false,
    source: '',
  };
}

function stringField(formData: FormData, name: string): string | undefined {
  const value = formData.get(name);
  return typeof value === 'string' ? value : undefined;
}

/** Champs lus dans l'envoi (`statut`, `motif`, `commentaire`, `revision`, `origine`, `nc-<n>-…`). */
export function readReviewForm(formData: FormData): ReviewFormFields {
  const nonConformities: NonConformityFields[] = [];
  // Une ligne de plus que la limite : le contrôle signale la première en trop.
  for (let index = 0; index <= REVIEW_LIMITS.nonConformities + 1; index++) {
    const field = (name: string) => `nc-${index}-${name}`;
    const description = stringField(formData, field('description'));
    const recommendation = stringField(formData, field('recommandation'));
    const impact = stringField(formData, field('impact'));
    const source = stringField(formData, field('source'));
    const quickWin = formData.has(field('facile'));
    const present =
      description !== undefined ||
      recommendation !== undefined ||
      impact !== undefined ||
      source !== undefined ||
      quickWin;
    if (!present) continue;
    while (nonConformities.length < index) nonConformities.push(blankNonConformity());
    nonConformities.push({
      description: description ?? '',
      recommendation: recommendation ?? '',
      impact: impact ?? '',
      quickWin,
      source: source ?? '',
    });
  }
  return {
    status: stringField(formData, 'statut') ?? '',
    reason: stringField(formData, 'motif') ?? '',
    comment: stringField(formData, 'commentaire') ?? '',
    revision: stringField(formData, 'revision') ?? '',
    origin: stringField(formData, 'origine') ?? '',
    nonConformities,
  };
}

/** « 5 000 » : nombre à la française dans les messages. */
const count = (n: number) => n.toLocaleString('fr-FR');

const tooLong = (what: string, limit: number) =>
  `${what} ne doit pas dépasser ${count(limit)} caractères.`;

const isFinalStatus = (value: string): value is FinalStatus =>
  (FINAL_STATUSES as readonly string[]).includes(value);

const isImpact = (value: string): value is UserImpact =>
  (USER_IMPACTS as readonly string[]).includes(value);

/** Ligne vide (rien de saisi, source mise à part) : ignorée à l'enregistrement. */
export const isBlankNonConformity = (row: NonConformityFields) =>
  row.description.trim() === '' &&
  row.recommendation.trim() === '' &&
  row.impact === '' &&
  !row.quickWin;

/** Non-conformités gardées et leurs erreurs, dans l'ordre du formulaire. */
function nonConformityErrors(rows: readonly NonConformityFields[]): {
  kept: NonConformity[];
  errors: FieldError[];
} {
  const kept: NonConformity[] = [];
  const errors: FieldError[] = [];
  let filled = 0;
  rows.forEach((row, index) => {
    if (isBlankNonConformity(row)) return;
    filled++;
    const field = (name: string) => `nc-${index}-${name}`;
    if (filled > REVIEW_LIMITS.nonConformities) {
      if (filled === REVIEW_LIMITS.nonConformities + 1) {
        errors.push({
          fieldId: field('description'),
          message: `${REVIEW_LIMITS.nonConformities} non-conformités au plus.`,
        });
      }
      return;
    }
    const description = row.description.trim();
    const recommendation = row.recommendation.trim();
    const rowErrors: FieldError[] = [];
    if (description === '') {
      rowErrors.push({ fieldId: field('description'), message: 'Décrivez cette non-conformité.' });
    } else if (description.length > REVIEW_LIMITS.description) {
      rowErrors.push({
        fieldId: field('description'),
        message: tooLong('La description', REVIEW_LIMITS.description),
      });
    }
    if (recommendation.length > REVIEW_LIMITS.recommendation) {
      rowErrors.push({
        fieldId: field('recommandation'),
        message: tooLong('La recommandation', REVIEW_LIMITS.recommendation),
      });
    }
    if (row.impact !== '' && !isImpact(row.impact)) {
      rowErrors.push({ fieldId: field('impact-non-precise'), message: 'Impact inconnu.' });
    }
    errors.push(...rowErrors);
    if (rowErrors.length > 0) return;
    kept.push({
      description,
      recommendation: recommendation === '' ? null : recommendation,
      impact: isImpact(row.impact) ? row.impact : null,
      quickWin: row.quickWin,
      source: row.source === '' ? null : row.source,
    });
  });
  return { kept, errors };
}

/** Révision lue : entier positif ou nul, sinon -1. */
function readRevision(value: string): number {
  return /^\d+$/.test(value) ? Number(value) : -1;
}

/**
 * Contrôle (limites de la spec 5.3, §4) ; non-conformités vides ignorées. Erreurs
 * dans l'ordre du formulaire (spec UI.6, §3.4). Origine
 * `proposal` seulement si le formulaire vient d'une reprise et que le statut choisi est celui repris
 * (`proposedFinal`).
 */
export function parseReviewForm(
  fields: ReviewFormFields,
  options: { proposedFinal: FinalStatus | null },
): ReviewFormResult {
  const errors: FieldError[] = [];
  const status = fields.status === NOT_TESTED ? null : fields.status;
  if (status !== null && !isFinalStatus(status)) {
    errors.push({ fieldId: STATUS_FIELD_ID, message: 'Choisissez un statut.' });
  }
  const { kept, errors: rowErrors } = nonConformityErrors(fields.nonConformities);
  errors.push(...rowErrors);
  const comment = fields.comment.trim();
  if (comment.length > REVIEW_LIMITS.comment) {
    errors.push({
      fieldId: 'commentaire',
      message: tooLong('Le commentaire', REVIEW_LIMITS.comment),
    });
  }
  const reason = fields.reason.trim();
  if (reason.length > MAX_REASON_LENGTH) {
    errors.push({ fieldId: 'motif', message: tooLong('Le motif', MAX_REASON_LENGTH) });
  }
  if (errors.length > 0 || (status !== null && !isFinalStatus(status))) {
    return { ok: false, errors };
  }
  const taken =
    fields.origin === PROPOSAL_ORIGIN &&
    options.proposedFinal !== null &&
    status === options.proposedFinal;
  return {
    ok: true,
    value: {
      status,
      ...(reason === '' ? {} : { reason }),
      comment: comment === '' ? null : comment,
      nonConformities: kept,
      revision: readRevision(fields.revision),
      origin: taken ? 'proposal' : 'manual',
    },
  };
}

/** Non-conformité enregistrée (ou rédigée), telle qu'affichée dans le formulaire. */
export function nonConformityFields(nc: NonConformity): NonConformityFields {
  return {
    description: nc.description,
    recommendation: nc.recommendation ?? '',
    impact: nc.impact ?? '',
    quickWin: nc.quickWin,
    source: nc.source ?? '',
  };
}

/** Formulaire prérempli avec la saisie enregistrée. */
export function reviewFormFrom(review: CriterionReview): ReviewFormFields {
  return {
    status: review.finalStatus ?? NOT_TESTED,
    reason: '',
    comment: review.comment ?? '',
    revision: String(review.revision),
    origin: '',
    nonConformities: review.nonConformities.map(nonConformityFields),
  };
}

/**
 * Non-conformités à afficher : saisies gardées en place, une vierge s'il n'y en a aucune, une de plus
 * sur demande, 50 au plus.
 */
export function nonConformityRows(
  fields: ReviewFormFields,
  options: { add?: boolean } = {},
): NonConformityFields[] {
  const rows =
    fields.nonConformities.length === 0 ? [blankNonConformity()] : [...fields.nonConformities];
  if (options.add === true && rows.length < REVIEW_LIMITS.nonConformities) {
    rows.push(blankNonConformity());
  }
  return rows;
}

/** Saisie sans la non-conformité de rang `index` (spec UI.6, §3.5) ; rang inconnu : inchangée. */
export function removeNonConformity(fields: ReviewFormFields, index: number): ReviewFormFields {
  return {
    ...fields,
    nonConformities: fields.nonConformities.filter((_, rank) => rank !== index),
  };
}
