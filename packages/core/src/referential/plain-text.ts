/** Texte du référentiel sans liens Markdown (`[texte](#ancre)` → texte) ni accents graves. */
export function plainText(markdown: string): string {
  return markdown.replaceAll(/\[([^\]]*)\]\([^)]*\)/g, '$1').replaceAll('`', '');
}
