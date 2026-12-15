/** Espace insécable, avant « % ». */
const NBSP = ' ';

/**
 * Marge des erreurs d'arrondi des nombres à virgule flottante (0,29 × 1000 = 289,99…). Un taux est une
 * fraction de dénominateur au plus de quelques milliers : un vrai écart avec un millième entier est
 * bien plus grand.
 */
const FLOAT_MARGIN = 1e-6;

/** Pourcentage à une décimale, arrondi vers le bas, virgule décimale, espace insécable : « 86,7 % ». */
export function formatRate(value: number): string {
  const permille = Math.floor(value * 1000 + FLOAT_MARGIN);
  const units = Math.floor(permille / 10);
  const tenths = permille % 10;
  return `${tenths === 0 ? units : `${units},${tenths}`}${NBSP}%`;
}
