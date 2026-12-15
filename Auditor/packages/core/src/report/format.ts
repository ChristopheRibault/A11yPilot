// Dates et titres affichés (application, rapport HTML).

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

/** Nom de l'audit, sinon « Audit du <date> ». */
export function auditTitle(name: string | null, createdAt: string, timeZone: string): string {
  return name ?? `Audit du ${formatDay(createdAt, timeZone)}`;
}

/**
 * Titre d'une page de l'échantillon (spec UI.4, §5.1) : « Page 1 · Accueil » ; « Page 1 » sans titre
 * propre (titre absent ou égal à l'adresse).
 */
export function pageHeading(index: number, title: string | null, url: string): string {
  const base = `Page ${index + 1}`;
  return title === null || title === url ? base : `${base} · ${title}`;
}
