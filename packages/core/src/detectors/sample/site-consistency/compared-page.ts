import type { Finding } from '../../../model/index.ts';

/**
 * Page à laquelle un constat compare la sienne (`page-1`) ; `null` : constat propre à une page.
 * Lue dans le message, sans les textes entre guillemets : ils viennent du site. La dernière mention
 * compte : un sélecteur cité avant (`#page-9`) n'est pas la page.
 */
export function comparedPageOf({ message }: Finding): string | null {
  return (
    message
      .replaceAll(/«[^»]*»/g, '')
      .match(/\bpage-\d+\b/g)
      ?.at(-1) ?? null
  );
}
