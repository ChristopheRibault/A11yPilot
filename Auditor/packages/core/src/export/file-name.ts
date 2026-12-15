const EXTENSIONS = { 'grille-audit': 'ods', 'rapport-audit': 'html' } as const;

const MAX_SLUG_LENGTH = 60;

/** « L’été à l’Œuvre » → « l-ete-a-l-oeuvre » ; vide si rien n'est utilisable. */
function slugOf(text: string): string {
  return text
    .toLowerCase()
    .replaceAll('œ', 'oe')
    .replaceAll('æ', 'ae')
    .normalize('NFD')
    .replaceAll(/\p{Mark}/gu, '')
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== '')
    .join('-')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-$/, '');
}

/** « 2026-12-10 » dans le fuseau donné. */
const isoDay = (date: string, timeZone: string): string =>
  new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeZone }).format(new Date(date));

/**
 * Nom d'un fichier exporté (spec 5.7, §3, règle 5) : `grille-audit-mediatheque-des-tilleuls.ods` ;
 * sans nom utilisable, la date de création de l'audit : `grille-audit-2026-12-10.ods`.
 */
export function exportFileName(
  kind: keyof typeof EXTENSIONS,
  audit: { name: string | null; createdAt: string },
  timeZone: string,
): string {
  const slug = slugOf(audit.name ?? '');
  return `${kind}-${slug === '' ? isoDay(audit.createdAt, timeZone) : slug}.${EXTENSIONS[kind]}`;
}
