import type { FieldError } from '../../../server/services/index.ts';

/**
 * Erreurs d'une ligne de formulaire (`<prefix>-<rang>-<champ>`) : celles de son rang d'origine,
 * renommées pour son rang affiché. Ligne ajoutée sur place (`origin` nul) : aucune.
 */
export function rowErrors(
  errors: readonly FieldError[],
  prefix: string,
  origin: number | null,
  index: number,
): FieldError[] {
  if (origin === null) return [];
  const from = `${prefix}-${origin}-`;
  return errors
    .filter((error) => error.fieldId.startsWith(from))
    .map((error) => ({
      ...error,
      fieldId: `${prefix}-${index}-${error.fieldId.slice(from.length)}`,
    }));
}
