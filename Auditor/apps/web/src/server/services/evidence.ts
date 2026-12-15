import {
  isArtifactKeySegment,
  UnknownArtifactError,
  type Evidence,
  type Finding,
  type Level,
} from '@a11y-auditor/core/store';
import type { ServiceContext } from '../context.ts';
import { auditTitle, pageHeading } from './format.ts';
import { guarded, pageIndex, pageView } from './review-access.ts';
import { reviewPaths } from './review-paths.ts';

// Preuves (spec 5.4, §3 à §5) : détail des constats, fichiers de l'outil, constats hors grille.
// Ni Next ni React ici (spec 5.1, §4).

/** Libellés des niveaux de constat (spec 5.4, §3). */
export const FINDING_LEVEL_LABELS: Readonly<Record<Level, string>> = {
  certain: 'Constat certain',
  review: 'À vérifier',
  ai: 'Proposition de l’IA',
};

/** Une preuve, prête à afficher. */
export type EvidenceView =
  | { kind: 'element'; selector: string; html: string | null }
  | { kind: 'excerpt'; label: string; value: string }
  | { kind: 'measure'; text: string }
  | { kind: 'screenshot'; href: string; alt: string };

/** Un constat, prêt à afficher. */
export interface FindingView {
  levelLabel: string;
  /** « Test 1.1.1 » ; `null` sans test. */
  test: string | null;
  message: string;
  recommendation: string | null;
  /** Documentation de la règle ; `null` sans adresse. */
  help: { href: string; label: string } | null;
  evidence: EvidenceView[];
}

/** Constat d'un groupe : `null` pour ce que la règle dit déjà (spec UI.7, §3.3). */
export type GroupedFindingView = Omit<FindingView, 'levelLabel' | 'message'> & {
  levelLabel: string | null;
  message: string | null;
};

/** Constats d'une même règle (`detector/ruleId`). */
export interface FindingDetailGroup {
  source: string;
  /** `certain` si l'un des constats l'est, sinon le niveau du premier. */
  level: Level;
  /** Message du premier constat. */
  message: string;
  /** Recommandation du premier constat qui en a une. */
  recommendation: string | null;
  /** Documentation du premier constat qui en a une. */
  help: FindingView['help'];
  count: number;
  findings: GroupedFindingView[];
}

/** Écran des constats hors grille d'une page (spec 5.4, §5). */
export interface UnmappedScreen {
  auditId: string;
  auditTitle: string;
  auditHref: string;
  /** `heading` : « Page 1 · Accueil » (spec UI.7, §5). */
  page: { id: string; title: string; url: string; href: string; heading: string };
  /** « 3 constats, 2 règles » ; `null` sans constat. */
  summary: string | null;
  groups: FindingDetailGroup[];
}

/** Fichier de preuve prêt à servir : contenu et en-têtes HTTP. */
export interface ServedFile {
  body: Uint8Array;
  headers: Record<string, string>;
}

/** En-têtes de sécurité de tout fichier servi (spec 5.4, §4.1). */
export const FILE_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; sandbox",
};

const NUMBER = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 });

/** Mesure en français : « contraste : 4,1 :1 (attendu : ≥ 4.5) ». */
export function formatMeasure(measure: Extract<Evidence, { kind: 'measure' }>): string {
  const value = [NUMBER.format(measure.value), measure.unit].filter((part) => part !== undefined);
  const expected = measure.expected === undefined ? '' : ` (attendu : ${measure.expected})`;
  return `${measure.name} : ${value.join(' ')}${expected}`;
}

/** `message` : message du constat, qui dit ce que montre une capture. */
export function evidenceView(evidence: Evidence, auditId: string, message: string): EvidenceView {
  switch (evidence.kind) {
    case 'element':
      return { kind: 'element', selector: evidence.selector, html: evidence.html ?? null };
    case 'excerpt':
      return { kind: 'excerpt', label: evidence.label ?? 'Extrait', value: evidence.value };
    case 'measure':
      return { kind: 'measure', text: formatMeasure(evidence) };
    case 'screenshot':
      return {
        kind: 'screenshot',
        href: reviewPaths.evidence(auditId, evidence.ref),
        alt: `Capture de l’outil : ${message}`,
      };
  }
}

/** Hôte d'une adresse de documentation ; `null` si elle est illisible. */
function hostOf(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

export function findingView(finding: Finding, auditId: string): FindingView {
  const host = finding.helpUrl === undefined ? null : hostOf(finding.helpUrl);
  return {
    levelLabel: FINDING_LEVEL_LABELS[finding.level],
    test: finding.test === undefined ? null : `Test ${finding.test}`,
    message: finding.message,
    recommendation: finding.recommendation ?? null,
    help:
      finding.helpUrl === undefined || host === null
        ? null
        : { href: finding.helpUrl, label: `Documentation de la règle (${host})` },
    evidence: finding.evidence.map((evidence) => evidenceView(evidence, auditId, finding.message)),
  };
}

/**
 * Constats regroupés par règle, dans l'ordre de leur première apparition. Le niveau, le message, la
 * recommandation et la documentation sont portés par la règle ; un constat ne garde que les siens,
 * quand ils diffèrent (spec UI.7, §3.3).
 */
export function findingDetailGroups(findings: Finding[], auditId: string): FindingDetailGroup[] {
  const bySource = new Map<string, Finding[]>();
  for (const finding of findings) {
    const source = `${finding.detector}/${finding.ruleId}`;
    bySource.set(source, [...(bySource.get(source) ?? []), finding]);
  }
  return [...bySource].flatMap(([source, members]) => {
    const [first] = members;
    if (first === undefined) return [];
    const views = members.map((finding) => findingView(finding, auditId));
    const level = members.some((finding) => finding.level === 'certain') ? 'certain' : first.level;
    const recommendation =
      views.find((view) => view.recommendation !== null)?.recommendation ?? null;
    const help = views.find((view) => view.help !== null)?.help ?? null;
    const levelLabel = FINDING_LEVEL_LABELS[level];
    return [
      {
        source,
        level,
        message: first.message,
        recommendation,
        help,
        count: members.length,
        findings: views.map((view) => ({
          ...view,
          levelLabel: view.levelLabel === levelLabel ? null : view.levelLabel,
          message: view.message === first.message ? null : view.message,
          recommendation: view.recommendation === recommendation ? null : view.recommendation,
          help: view.help?.href === help?.href ? null : view.help,
        })),
      },
    ];
  });
}

/** Constats affichés sans dépliage, au plus, par règle (spec UI.7, §3.2). */
const MAX_UNFOLDED = 3;

export const unfoldedByDefault = (count: number): boolean => count <= MAX_UNFOLDED;

/** « 3 constats, 2 règles » ; `null` sans constat. */
export function unmappedSummary(groups: readonly FindingDetailGroup[]): string | null {
  if (groups.length === 0) return null;
  const plural = (count: number, noun: string) => `${count} ${noun}${count > 1 ? 's' : ''}`;
  const total = groups.reduce((sum, group) => sum + group.count, 0);
  return `${plural(total, 'constat')}, ${plural(groups.length, 'règle')}`;
}

export function getUnmappedScreen(
  ctx: ServiceContext,
  auditId: string,
  pageId: string,
): UnmappedScreen {
  const review = guarded(auditId, pageId, undefined, () =>
    ctx.repository.getUnmappedReview(auditId, pageId),
  );
  const page = pageView(review.page);
  const groups = findingDetailGroups(review.findings, auditId);
  return {
    auditId,
    auditTitle: auditTitle(review.auditName, review.auditCreatedAt, ctx.timeZone),
    auditHref: `/audits/${auditId}`,
    page: {
      ...page,
      href: reviewPaths.grid(auditId, pageId),
      heading: pageHeading(pageIndex(ctx, auditId, pageId), page.title, page.url),
    },
    summary: unmappedSummary(groups),
    groups,
  };
}

/** Types servis selon l'extension : le DOM rendu, code du site audité, n'est jamais servi en HTML. */
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  html: 'text/plain; charset=utf-8',
};

/** Fichier de l'outil cité par la base pour cet audit (spec 5.4, §4.1) ; `null` : 404. */
export async function readEvidenceFile(
  ctx: ServiceContext,
  auditId: string,
  segments: string[],
): Promise<ServedFile | null> {
  if (segments.length === 0 || !segments.every(isArtifactKeySegment)) return null;
  const key = segments.join('/');
  const contentType = CONTENT_TYPES[key.slice(key.lastIndexOf('.') + 1)];
  if (contentType === undefined || !ctx.repository.isAuditArtifact(auditId, key)) return null;
  let body: Uint8Array;
  try {
    body = await ctx.artifactsFor(auditId).get(key);
  } catch (error) {
    if (error instanceof UnknownArtifactError) return null;
    throw error;
  }
  const headers: Record<string, string> = {
    ...FILE_SECURITY_HEADERS,
    'Content-Type': contentType,
    'Cache-Control': 'private, max-age=31536000, immutable',
  };
  if (key.endsWith('.html')) {
    headers['Content-Disposition'] = `inline; filename="dom-${segments[0] ?? 'page'}.txt"`;
  }
  return { body, headers };
}
