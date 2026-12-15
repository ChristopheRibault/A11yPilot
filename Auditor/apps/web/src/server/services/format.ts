import type { ReportAi } from '@a11y-auditor/core/store';

// Dans le cœur depuis la 5.7 : le rapport HTML les utilise.
export { auditTitle, formatDateTime, formatDay, pageHeading } from '@a11y-auditor/core/store';

/** Espace insécable (typographie française : avant « ? », « : », à l'intérieur des guillemets). */
export const NBSP = '\u00a0';

/** Texte entre guillemets français, espaces insécables à l'intérieur (spec UI.3, §5.1). */
export function quoted(text: string): string {
  return `«\u00a0${text}\u00a0»`;
}

/** « 0 critère décidé sur 212 », « 2 critères décidés sur 212 ». */
export function progressLabel(decided: number, total: number): string {
  const s = decided > 1 ? 's' : '';
  return `${decided} critère${s} décidé${s} sur ${total}`;
}

/** « 0 / 212 critères » : avancement court de la liste des audits (spec UI.1, §5.1). */
export function shortProgressLabel(decided: number, total: number): string {
  return `${decided} / ${total} critère${total > 1 ? 's' : ''}`;
}

/** « 3 pages, 1 non auditable », « 2 pages », « 1 page » (spec UI.1, §5.1). */
export function pagesLabel(count: number, failed: number): string {
  const pages = `${count} page${count > 1 ? 's' : ''}`;
  if (failed === 0) return pages;
  return `${pages}, ${failed} non auditable${failed > 1 ? 's' : ''}`;
}

/** Montant en dollars : quatre décimales au plus, virgule décimale. */
function dollars(amount: number): string {
  return `${amount.toLocaleString('fr-FR', { maximumFractionDigits: 4 })} $`;
}

/** « fake mini, 0,0123 $ dépensés sur 1 $ », ou « Non utilisée ». */
export function aiLabel(ai: ReportAi | null): string {
  if (ai === null) return 'Non utilisée';
  return `${ai.provider} ${ai.model}, ${dollars(ai.spentUsd)} dépensés sur ${dollars(ai.maxUsd)}`;
}
