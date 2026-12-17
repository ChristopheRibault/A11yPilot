import { createHash } from 'node:crypto';
import type { LlmImage } from './types.ts';

/** Ce qui détermine la réponse d'une demande. */
export interface LlmCacheKeyParts {
  /** `LlmClient.identity`. */
  client: string;
  system: string;
  user: string;
  images?: readonly LlmImage[];
  jsonSchema: Record<string, unknown>;
  maxOutputTokens: number;
}

/** Version du format : la changer invalide tout le cache. */
const CACHE_KEY_VERSION = 1;

/** Clé du cache : SHA-256 (hexadécimal) du JSON canonique de la demande. */
export function llmCacheKey({ images = [], ...parts }: LlmCacheKeyParts): string {
  // Sans image, la clé reste celle d'avant les images : le cache existant sert toujours.
  const digests = images.map(({ label, mediaType, data }) => ({
    label,
    mediaType,
    sha256: sha256(data),
  }));
  const key = { ...parts, ...(digests.length === 0 ? {} : { images: digests }) };
  return sha256(canonicalJson({ ...key, v: CACHE_KEY_VERSION }));
}

const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

/** JSON sans espace, clés d'objets triées à toute profondeur, ordre des tableaux conservé. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const members = Object.keys(record)
      .sort(compareCodeUnits)
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`);
    return `{${members.join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Ordre des unités de code, indépendant de la langue du système. */
function compareCodeUnits(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
