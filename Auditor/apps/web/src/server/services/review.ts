import {
  ATTACHMENT_LIMITS,
  AuditStateError,
  PROPOSED_STATUSES,
  REVIEW_LIMITS,
  ReviewConflictError,
  type CriterionReview,
  type CriterionVerdict,
  type DecisionOrigin,
  type FinalStatus,
  type FindingCounts,
  type NonConformity,
  type ProposedStatus,
} from '@a11y-auditor/core/store';
import type { ServiceContext } from '../context.ts';
import type { FieldError } from './audit-form.ts';
import { findingDetailGroups, type FindingDetailGroup } from './evidence.ts';
import { PAGE_TYPE_LABELS, type Progress } from './audits.ts';
import { auditTitle, formatDateTime, pageHeading, progressLabel } from './format.ts';
import {
  IMPACT_LABELS,
  PROPOSAL_ORIGIN,
  STATUS_FIELD_ID,
  nonConformityFields,
  parseReviewForm,
  reviewFormFrom,
  type NonConformityFields,
  type ReviewFormFields,
} from './review-form.ts';
import { guarded, pageIndex, pageView } from './review-access.ts';
import { reviewPaths } from './review-paths.ts';

export { ReviewNotFoundError } from './review-access.ts';
export { reviewPaths } from './review-paths.ts';

// Grille de saisie préremplie (spec 5.3) : grille d'une page, écran d'un critère, reprise des
// propositions, enregistrement. Ni Next ni React ici (spec 5.1, §4).

/** Libellés des statuts finaux, « Non testé » compris (spec 5.3, §3). */
export const FINAL_STATUS_LABELS: Readonly<Record<FinalStatus | 'NT', string>> = {
  C: 'Conforme',
  NC: 'Non conforme',
  NA: 'Non applicable',
  NT: 'Non testé',
};

export const DECISION_ORIGIN_LABELS: Readonly<Record<DecisionOrigin, string>> = {
  manual: 'Saisie',
  proposal: 'Reprise de la proposition',
};

/** Texte du référentiel sans liens Markdown (`[texte](#ancre)` → texte) ni accents graves. */
export function plainText(markdown: string): string {
  return markdown.replaceAll(/\[([^\]]*)\]\([^)]*\)/g, '$1').replaceAll('`', '');
}

// --- Filtres de la grille ---

export type FinalFilter = 'tous' | 'NT' | FinalStatus;
export type ProposedFilter = 'toutes' | ProposedStatus;

export interface GridFilters {
  final: FinalFilter;
  proposed: ProposedFilter;
}

/** Paramètres de l'adresse (`statut`, `proposition`) ; valeur absente ou inconnue : pas de filtre. */
export function parseGridFilters(params: {
  statut?: string | string[];
  proposition?: string | string[];
}): GridFilters {
  const one = (value: string | string[] | undefined) =>
    typeof value === 'string' ? value : undefined;
  const final = one(params.statut);
  const proposed = one(params.proposition);
  return {
    final: (FINAL_FILTERS as readonly string[]).includes(final ?? '')
      ? (final as FinalFilter)
      : 'tous',
    proposed: (PROPOSED_STATUSES as readonly string[]).includes(proposed ?? '')
      ? (proposed as ProposedStatus)
      : 'toutes',
  };
}

// --- Constats et reprise de la proposition (spec 5.3, §3) ---

/** Constats d'un critère regroupés par règle (`detector/ruleId`), dans l'ordre d'apparition. */
export interface FindingGroup {
  source: string;
  detector: string;
  ruleId: string;
  /** `certain` si l'un des constats l'est, sinon le niveau du premier. */
  level: 'certain' | 'review' | 'ai';
  /** Message du premier constat. */
  message: string;
  /** Recommandation du premier constat qui en a une. */
  recommendation: string | null;
  /** Nombre de constats du groupe. */
  count: number;
  /** Sélecteurs des éléments (première preuve `element` de chaque constat), sans doublon. */
  selectors: string[];
}

export function findingGroups(verdict: CriterionVerdict): FindingGroup[] {
  const groups = new Map<string, FindingGroup>();
  for (const finding of verdict.findings) {
    const source = `${finding.detector}/${finding.ruleId}`;
    const group = groups.get(source) ?? {
      source,
      detector: finding.detector,
      ruleId: finding.ruleId,
      level: finding.level,
      message: finding.message,
      recommendation: null,
      count: 0,
      selectors: [],
    };
    group.count++;
    if (finding.level === 'certain') group.level = 'certain';
    group.recommendation ??= finding.recommendation ?? null;
    const element = finding.evidence.find((evidence) => evidence.kind === 'element');
    if (element !== undefined && !group.selectors.includes(element.selector)) {
      group.selectors.push(element.selector);
    }
    groups.set(source, group);
  }
  return [...groups.values()];
}

/** Non-conformité rédigée à partir d'un groupe (spec 5.3, §3.2). */
export function nonConformityFromGroup(group: FindingGroup): NonConformity {
  const heading = group.count > 1 ? `${group.message} (${group.count} éléments)` : group.message;
  const description = [heading, ...group.selectors.slice(0, MAX_DRAFT_SELECTORS)].join('\n');
  return {
    description: clip(description, REVIEW_LIMITS.description),
    recommendation:
      group.recommendation === null
        ? null
        : clip(group.recommendation, REVIEW_LIMITS.recommendation),
    impact: null,
    quickWin: false,
    source: group.source,
  };
}

/**
 * Préremplissage du §3.1 : « non conforme » → NC et une non-conformité par règle à constat
 * `certain` ; « non applicable » → NA ; sinon `null` (pas de bouton « Reprendre la proposition »).
 */
export function proposalDraft(
  verdict: CriterionVerdict,
): { status: FinalStatus; nonConformities: NonConformity[] } | null {
  if (verdict.proposedStatus === 'non_applicable') return { status: 'NA', nonConformities: [] };
  if (verdict.proposedStatus !== 'non_conforme') return null;
  return {
    status: 'NC',
    nonConformities: findingGroups(verdict)
      .filter((group) => group.level === 'certain')
      .map(nonConformityFromGroup),
  };
}

/**
 * Formulaire après « Reprendre la proposition » : statut repris, origine `proposition`, non-conformités
 * ajoutées à la suite (lignes vides retirées, source déjà présente non reprise).
 */
export function takeProposal(
  fields: ReviewFormFields,
  verdict: CriterionVerdict,
): ReviewFormFields {
  const draft = proposalDraft(verdict);
  if (draft === null) return fields;
  return {
    ...fields,
    status: draft.status,
    origin: PROPOSAL_ORIGIN,
    nonConformities: withDrafts(fields.nonConformities, draft.nonConformities),
  };
}

/** Formulaire après « Reprendre comme non-conformité » sur un groupe de constats. */
export function takeFinding(
  fields: ReviewFormFields,
  verdict: CriterionVerdict,
  source: string,
): ReviewFormFields {
  const group = findingGroups(verdict).find((candidate) => candidate.source === source);
  if (group === undefined) return fields;
  return {
    ...fields,
    nonConformities: withDrafts(fields.nonConformities, [nonConformityFromGroup(group)]),
  };
}

/** Bouton qui a envoyé le formulaire (`name="intent"`). */
export type ReviewIntent =
  | { kind: 'save'; next: boolean }
  | { kind: 'add-non-conformity' }
  | { kind: 'remove-non-conformity'; index: number }
  | { kind: 'take-proposal' }
  | { kind: 'take-finding'; source: string };

/** Valeurs du champ `intent`. */
export const REVIEW_INTENTS = {
  save: 'enregistrer',
  saveNext: 'enregistrer-suivant',
  add: 'ajouter-non-conformite',
  /** Suivie du rang (à partir de 0) : `retirer-non-conformite:1`. */
  remove: 'retirer-non-conformite:',
  takeProposal: 'reprendre-proposition',
  /** Suivie de la source : `reprendre-constat:axe/image-alt`. */
  takeFinding: 'reprendre-constat:',
} as const;

/** Intention lue dans l'envoi ; absente ou inconnue : enregistrer (touche Entrée). */
export function readReviewIntent(formData: FormData): ReviewIntent {
  const intent = formData.get('intent');
  if (intent === REVIEW_INTENTS.saveNext) return { kind: 'save', next: true };
  if (intent === REVIEW_INTENTS.add) return { kind: 'add-non-conformity' };
  if (intent === REVIEW_INTENTS.takeProposal) return { kind: 'take-proposal' };
  if (typeof intent === 'string' && intent.startsWith(REVIEW_INTENTS.remove)) {
    const rank = intent.slice(REVIEW_INTENTS.remove.length);
    if (/^\d+$/.test(rank)) return { kind: 'remove-non-conformity', index: Number(rank) };
  }
  if (typeof intent === 'string' && intent.startsWith(REVIEW_INTENTS.takeFinding)) {
    const source = intent.slice(REVIEW_INTENTS.takeFinding.length);
    if (source !== '') return { kind: 'take-finding', source };
  }
  return { kind: 'save', next: false };
}

// --- Écrans ---

export interface GridRow {
  criterion: string;
  /** Intitulé officiel sans liens. */
  title: string;
  href: string;
  proposedStatus: ProposedStatus;
  /** « 2 certains, 1 à vérifier, 1 de l’IA » ; « Aucun ». */
  findingsLabel: string;
  finalStatus: FinalStatus | null;
  /** « Conforme »… « Non testé ». */
  finalLabel: string;
  /** Images de l'auditeur (spec 5.4, §6.4). */
  attachmentCount: number;
  /** « 1 image », « 2 images » ; `null` sans image (spec UI.5, §5.1). */
  attachmentLabel: string | null;
}

export interface GridTheme {
  number: number;
  title: string;
  /** Identifiant de la section, cible du sommaire : `thematique-1`. */
  anchor: string;
  /** Critères décidés de toute la thématique, filtres non compris. */
  decided: number;
  total: number;
  /** « 2 / 9 décidés ». */
  progressLabel: string;
  rows: GridRow[];
}

/** Page voisine de l'échantillon (spec UI.5, §5.1). */
export interface GridPageLink {
  /** « Page 3 », « Page 1 · Accueil ». */
  heading: string;
  href: string;
}

export interface PageGrid {
  auditId: string;
  auditTitle: string;
  auditHref: string;
  page: {
    id: string;
    title: string;
    url: string;
    /** « Page 1 · Accueil » (spec UI.5, §5.1). */
    heading: string;
    typeLabel: string | null;
  };
  /** Critères décidés de la page, libellé « 2 critères décidés sur 106 ». */
  progress: Progress;
  /** Saisie possible (audit « à relire »). */
  editable: boolean;
  filters: GridFilters;
  /** Un filtre restreint la grille : lien « Tout afficher » vers `resetHref`. */
  filtered: boolean;
  resetHref: string;
  /** Pages auditées voisines dans l'ordre du plan ; `null` en bout de liste. */
  previousPage: GridPageLink | null;
  nextPage: GridPageLink | null;
  /** Critères retenus par les filtres. */
  shownCount: number;
  /** Thématiques ayant au moins un critère retenu. */
  themes: GridTheme[];
  /** Preuves de la page (spec 5.4, §4.2). */
  evidence: { screenshotHref: string; domHref: string };
  /** Lien vers les constats hors grille ; `null` s'il n'y en a pas (spec 5.4, §5). */
  unmapped: { label: string; href: string } | null;
}

export function getPageGrid(
  ctx: ServiceContext,
  auditId: string,
  pageId: string,
  filters: GridFilters,
): PageGrid {
  const review = guarded(auditId, pageId, undefined, () =>
    ctx.repository.getPageReview(auditId, pageId),
  );
  const rowsById = new Map(review.criteria.map((row) => [row.criterion, row]));
  const themes: GridTheme[] = [];
  let shownCount = 0;
  for (const theme of ctx.referential.themes) {
    const rows: GridRow[] = [];
    let decided = 0;
    let total = 0;
    for (const criterion of ctx.referential.criteria) {
      const row = rowsById.get(criterion.id);
      if (criterion.theme !== theme.number || row === undefined) continue;
      total += 1;
      if (row.finalStatus !== null) decided += 1;
      if (!matches(filters, row.finalStatus, row.proposedStatus)) continue;
      rows.push({
        criterion: criterion.id,
        title: plainText(criterion.title),
        href: reviewPaths.criterion(auditId, pageId, criterion.id),
        proposedStatus: row.proposedStatus,
        findingsLabel: findingsLabel(row.findings),
        finalStatus: row.finalStatus,
        finalLabel: FINAL_STATUS_LABELS[row.finalStatus ?? 'NT'],
        attachmentCount: row.attachmentCount,
        attachmentLabel: attachmentLabel(row.attachmentCount),
      });
    }
    shownCount += rows.length;
    if (rows.length > 0) {
      themes.push({
        number: theme.number,
        title: theme.title,
        anchor: `thematique-${theme.number}`,
        decided,
        total,
        progressLabel: `${decided} / ${total} décidé${decided > 1 ? 's' : ''}`,
        rows,
      });
    }
  }
  const neighbours = neighbourPages(ctx, auditId, pageId);
  const page = pageView(review.page);
  return {
    auditId,
    auditTitle: auditTitle(review.auditName, review.auditCreatedAt, ctx.timeZone),
    auditHref: `/audits/${auditId}`,
    page: {
      ...page,
      heading: pageHeading(neighbours.index, page.title, page.url),
      typeLabel:
        review.page.planned.type === undefined ? null : PAGE_TYPE_LABELS[review.page.planned.type],
    },
    progress: {
      decided: review.decidedCount,
      total: review.criteria.length,
      label: progressLabel(review.decidedCount, review.criteria.length),
    },
    editable: review.auditStatus === 'review',
    filters,
    filtered: filters.final !== 'tous' || filters.proposed !== 'toutes',
    resetHref: reviewPaths.grid(auditId, pageId),
    previousPage: neighbours.previous,
    nextPage: neighbours.next,
    shownCount,
    themes,
    evidence: {
      screenshotHref: reviewPaths.evidence(auditId, review.page.screenshotRef),
      domHref: reviewPaths.evidence(auditId, review.page.domRef),
    },
    unmapped:
      review.unmappedCount === 0
        ? null
        : {
            label: `Constats hors grille (${review.unmappedCount})`,
            href: reviewPaths.unmapped(auditId, pageId),
          },
  };
}

/** « 1 image », « 2 images » ; `null` sans image. */
function attachmentLabel(count: number): string | null {
  if (count === 0) return null;
  return `${count} image${count > 1 ? 's' : ''}`;
}

/** Rang de la page dans le plan, pages auditées voisines (les non auditables sont sautées). */
function neighbourPages(
  ctx: ServiceContext,
  auditId: string,
  pageId: string,
): { index: number; previous: GridPageLink | null; next: GridPageLink | null } {
  const pages = ctx.repository.getAuditReport(auditId)?.pages ?? [];
  const links = pages.flatMap((page, index) =>
    page.audited
      ? [
          {
            id: page.id,
            index,
            link: {
              heading: pageHeading(
                index,
                page.planned.label ?? page.title ?? page.planned.url,
                page.planned.url,
              ),
              href: reviewPaths.grid(auditId, page.id),
            },
          },
        ]
      : [],
  );
  const position = links.findIndex((entry) => entry.id === pageId);
  return {
    index: links[position]?.index ?? pages.findIndex((page) => page.id === pageId),
    previous: links[position - 1]?.link ?? null,
    next: links[position + 1]?.link ?? null,
  };
}

export interface DecisionView {
  /** « 14 décembre 2026 à 10:00 ». */
  dateLabel: string;
  fromLabel: string;
  toLabel: string;
  originLabel: string;
  reason: string | null;
}

/** Image de l'auditeur, prête à afficher (spec 5.4, §6.4). */
export interface AttachmentView {
  id: number;
  href: string;
  /** Légende : texte de remplacement de l'image. */
  alt: string;
  /** « Ajoutée le 14 décembre 2026 à 10:00 ». */
  dateLabel: string;
  deleteHref: string;
  /** « Supprimer l’image : <légende> ». */
  deleteLabel: string;
}

/** Décision enregistrée d'un critère. */
export interface StoredReview {
  finalStatus: FinalStatus | null;
  comment: string | null;
  nonConformities: {
    description: string;
    recommendation: string | null;
    /** « Mineur », « Majeur », « Bloquant » ; `null` : non précisé. */
    impactLabel: string | null;
    quickWin: boolean;
  }[];
}

export interface CriterionScreen {
  auditId: string;
  auditTitle: string;
  auditHref: string;
  editable: boolean;
  /** `heading` : « Page 1 · Accueil » (spec UI.6, §5.1). */
  page: { id: string; title: string; url: string; href: string; heading: string };
  criterion: {
    id: string;
    themeNumber: number;
    themeTitle: string;
    title: string;
    tests: { id: string; lines: string[] }[];
  };
  proposal: {
    status: ProposedStatus;
    coveredBy: string[];
    failedDetectors: string[];
    notApplicableBy: string[];
    /** Groupes de constats, 3 sélecteurs au plus chacun, avec le détail des constats (spec 5.4, §3). */
    groups: (FindingGroup & Pick<FindingDetailGroup, 'help' | 'findings'>)[];
    /** Statut repris par « Reprendre la proposition » ; `null` : pas de bouton. */
    proposedFinal: FinalStatus | null;
  };
  /** Saisie enregistrée. */
  form: ReviewFormFields;
  /** La même, prête à afficher : en-tête, lecture seule, conflit (spec UI.6, §3.9). */
  stored: StoredReview;
  revision: number;
  /** Non-conformités enregistrées qui ne comptent pas : statut autre que NC. */
  ignoredNonConformities: number;
  /** Journal du critère, plus récent d'abord. */
  decisions: DecisionView[];
  previousHref: string | null;
  nextHref: string | null;
  saveHref: string;
  /** Images de l'auditeur, dans l'ordre d'ajout (spec 5.4, §6.4). */
  attachments: AttachmentView[];
  /** Formulaire d'ajout : audit « à relire » et moins de 10 images. */
  canAddAttachment: boolean;
  addAttachmentHref: string;
}

export function getCriterionScreen(
  ctx: ServiceContext,
  auditId: string,
  pageId: string,
  criterion: string,
): CriterionScreen {
  const review = criterionReview(ctx, auditId, pageId, criterion);
  const official = ctx.referential.get(criterion);
  const ids = ctx.referential.criteria.map((c) => c.id);
  const index = ids.indexOf(criterion);
  const neighbour = (id: string | undefined) =>
    id === undefined ? null : reviewPaths.criterion(auditId, pageId, id);
  const { verdict } = review;
  const page = pageView(review.page);
  const details = new Map(
    findingDetailGroups(verdict.findings, auditId).map((group) => [group.source, group]),
  );
  return {
    auditId,
    auditTitle: auditTitle(review.auditName, review.auditCreatedAt, ctx.timeZone),
    auditHref: `/audits/${auditId}`,
    editable: review.auditStatus === 'review',
    page: {
      ...page,
      href: reviewPaths.grid(auditId, pageId),
      heading: pageHeading(pageIndex(ctx, auditId, pageId), page.title, page.url),
    },
    criterion: {
      id: criterion,
      themeNumber: official.theme,
      themeTitle: ctx.referential.themes.find((t) => t.number === official.theme)?.title ?? '',
      title: plainText(official.title),
      tests: official.tests.map((test) => ({ id: test.id, lines: test.text.map(plainText) })),
    },
    proposal: {
      status: verdict.proposedStatus,
      coveredBy: verdict.coveredBy,
      failedDetectors: verdict.failedDetectors,
      notApplicableBy: verdict.notApplicableBy,
      groups: findingGroups(verdict).map((group) => ({
        ...group,
        selectors: group.selectors.slice(0, SHOWN_SELECTORS),
        help: details.get(group.source)?.help ?? null,
        findings: details.get(group.source)?.findings ?? [],
      })),
      proposedFinal: proposalDraft(verdict)?.status ?? null,
    },
    form: reviewFormFrom(review),
    stored: {
      finalStatus: review.finalStatus,
      comment: review.comment,
      nonConformities: review.nonConformities.map((nc) => ({
        description: nc.description,
        recommendation: nc.recommendation,
        impactLabel: nc.impact === null ? null : IMPACT_LABELS[nc.impact],
        quickWin: nc.quickWin,
      })),
    },
    revision: review.revision,
    ignoredNonConformities: review.finalStatus === 'NC' ? 0 : review.nonConformities.length,
    decisions: review.decisions.toReversed().map((decision) => ({
      dateLabel: formatDateTime(decision.at, ctx.timeZone),
      fromLabel: FINAL_STATUS_LABELS[decision.from ?? 'NT'],
      toLabel: FINAL_STATUS_LABELS[decision.to ?? 'NT'],
      originLabel: DECISION_ORIGIN_LABELS[decision.origin],
      reason: decision.reason,
    })),
    previousHref: neighbour(ids[index - 1]),
    nextHref: neighbour(ids[index + 1]),
    saveHref: reviewPaths.save(auditId, pageId, criterion),
    attachments: review.attachments.map((attachment) => ({
      id: attachment.id,
      href: reviewPaths.attachment(auditId, attachment.id),
      alt: attachment.caption,
      dateLabel: `Ajoutée le ${formatDateTime(attachment.createdAt, ctx.timeZone)}`,
      deleteHref: reviewPaths.deleteAttachment(auditId, pageId, criterion, attachment.id),
      deleteLabel: `Supprimer l’image : ${attachment.caption}`,
    })),
    canAddAttachment:
      review.auditStatus === 'review' && review.attachments.length < ATTACHMENT_LIMITS.perCriterion,
    addAttachmentHref: reviewPaths.addAttachment(auditId, pageId, criterion),
  };
}

/** Formulaire après un bouton de reprise (spec 5.3, §6.3) : prérempli, rien n'est enregistré. */
export function prefillReview(
  ctx: ServiceContext,
  auditId: string,
  pageId: string,
  criterion: string,
  fields: ReviewFormFields,
  intent: Extract<ReviewIntent, { kind: 'take-proposal' | 'take-finding' }>,
): ReviewFormFields {
  const { verdict } = criterionReview(ctx, auditId, pageId, criterion);
  return intent.kind === 'take-proposal'
    ? takeProposal(fields, verdict)
    : takeFinding(fields, verdict, intent.source);
}

export type SaveReviewResult =
  | { ok: true; decision: boolean; nextHref: string | null }
  | { ok: false; errors: FieldError[]; conflict: { revision: number } | null };

/** Contrôle puis enregistre la saisie d'un critère (spec 5.3, §5.2 et §7). */
export function saveCriterionReview(
  ctx: ServiceContext,
  auditId: string,
  pageId: string,
  criterion: string,
  fields: ReviewFormFields,
): SaveReviewResult {
  const review = criterionReview(ctx, auditId, pageId, criterion);
  const proposedFinal = proposalDraft(review.verdict)?.status ?? null;
  const parsed = parseReviewForm(fields, { proposedFinal });
  if (!parsed.ok) return { ok: false, errors: parsed.errors, conflict: null };
  const { value } = parsed;
  try {
    const saved = ctx.repository.saveReview({
      auditId,
      pageId,
      criterion,
      revision: value.revision,
      status: value.status,
      origin: value.origin,
      ...(value.reason === undefined ? {} : { reason: value.reason }),
      comment: value.comment,
      nonConformities: value.nonConformities,
    });
    const ids = ctx.referential.criteria.map((c) => c.id);
    const next = ids[ids.indexOf(criterion) + 1];
    return {
      ok: true,
      decision: saved.decision !== null,
      nextHref: next === undefined ? null : reviewPaths.criterion(auditId, pageId, next),
    };
  } catch (error) {
    if (error instanceof ReviewConflictError) {
      return {
        ok: false,
        errors: [{ fieldId: STATUS_FIELD_ID, message: CONFLICT_MESSAGE }],
        conflict: { revision: error.currentRevision },
      };
    }
    if (error instanceof AuditStateError) {
      return {
        ok: false,
        errors: [{ fieldId: STATUS_FIELD_ID, message: NOT_EDITABLE_MESSAGE }],
        conflict: null,
      };
    }
    throw error;
  }
}

// --- Outils internes ---

const FINAL_FILTERS: readonly FinalFilter[] = ['tous', 'NT', 'C', 'NC', 'NA'];
/** Sélecteurs repris dans une non-conformité rédigée, affichés dans un groupe de constats. */
const MAX_DRAFT_SELECTORS = 5;
const SHOWN_SELECTORS = 3;

export const CONFLICT_MESSAGE =
  'Ce critère a été modifié dans un autre onglet. Comparez avec la version enregistrée, puis enregistrez de nouveau.';
const NOT_EDITABLE_MESSAGE = 'Saisie impossible : l’audit n’est pas à relire.';

/** Texte coupé à `max` caractères, « … » compris. */
function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** Ligne sans rien de saisi : retirée quand on reprend une proposition ou un constat. */
const isBlank = (row: NonConformityFields) =>
  row.description.trim() === '' &&
  row.recommendation.trim() === '' &&
  row.impact === '' &&
  !row.quickWin;

const hasSource = (rows: readonly NonConformityFields[], source: string) =>
  rows.some((row) => row.source === source);

/** Lignes saisies (vides retirées) suivies des non-conformités rédigées dont la source est nouvelle. */
function withDrafts(
  rows: readonly NonConformityFields[],
  drafts: readonly NonConformity[],
): NonConformityFields[] {
  const kept = rows.filter((row) => !isBlank(row));
  const added = drafts
    .filter((draft) => draft.source === null || !hasSource(kept, draft.source))
    .map(nonConformityFields);
  return [...kept, ...added];
}

function matches(filters: GridFilters, final: FinalStatus | null, proposed: ProposedStatus) {
  const finalOk = filters.final === 'tous' || (final ?? 'NT') === filters.final;
  return finalOk && (filters.proposed === 'toutes' || proposed === filters.proposed);
}

/** « 2 certains, 1 à vérifier, 1 de l’IA » ; « Aucun ». */
function findingsLabel({ certain, review, ai }: FindingCounts): string {
  const parts: string[] = [];
  if (certain > 0) parts.push(`${certain} certain${certain > 1 ? 's' : ''}`);
  if (review > 0) parts.push(`${review} à vérifier`);
  if (ai > 0) parts.push(`${ai} de l’IA`);
  return parts.length === 0 ? 'Aucun' : parts.join(', ');
}

/** Libellé, sinon titre du document, sinon adresse demandée. */
function criterionReview(
  ctx: ServiceContext,
  auditId: string,
  pageId: string,
  criterion: string,
): CriterionReview {
  return guarded(auditId, pageId, criterion, () =>
    ctx.repository.getCriterionReview(auditId, pageId, criterion),
  );
}
