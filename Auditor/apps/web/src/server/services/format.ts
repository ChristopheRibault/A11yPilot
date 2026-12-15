import type { ReportAi } from '@a11y-auditor/core/store';

/** « 10 décembre 2026 » dans le fuseau donné. */
export function formatDay(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone,
  }).format(new Date(iso));
}

/** « 10 décembre 2026 à 13:00 » dans le fuseau donné. */
export function formatDateTime(iso: string, timeZone: string): string {
  const time = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(new Date(iso));
  return `${formatDay(iso, timeZone)} à ${time}`;
}

/** Espace insécable (typographie française : avant « ? », « : », à l'intérieur des guillemets). */
export const NBSP = '\u00a0';

/** Texte entre guillemets français, espaces insécables à l'intérieur (spec UI.3, §5.1). */
export function quoted(text: string): string {
  return `«\u00a0${text}\u00a0»`;
}

/** Nom de l'audit, sinon « Audit du <date> ». */
export function auditTitle(name: string | null, createdAt: string, timeZone: string): string {
  return name ?? `Audit du ${formatDay(createdAt, timeZone)}`;
}

/** « 0 critère décidé sur 212 », « 2 critères décidés sur 212 ». */
export function progressLabel(decided: number, total: number): string {
  const s = decided > 1 ? 's' : '';
  return `${decided} critère${s} décidé${s} sur ${total}`;
}

/**
 * Titre d'une page de l'échantillon (spec UI.4, §5.1) : « Page 1 · Accueil » ; « Page 1 » sans titre
 * propre (titre absent ou égal à l'adresse).
 */
export function pageHeading(index: number, title: string | null, url: string): string {
  const base = `Page ${index + 1}`;
  return title === null || title === url ? base : `${base} · ${title}`;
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
