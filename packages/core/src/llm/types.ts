/** Fournisseur derrière un `LlmClient`. */
export type LlmProvider = 'anthropic' | 'openai-compatible' | 'fake';

/** Image jointe à une demande (spec 7.1), précédée de son libellé dans le message. */
export interface LlmImage {
  label: string;
  mediaType: 'image/png';
  data: Uint8Array;
}

/** Demande déjà rédigée, telle qu'elle part vers le fournisseur. */
export interface LlmCompletionRequest {
  system: string;
  user: string;
  /** Images, placées avant le texte. Absentes : message de texte seul. */
  images?: readonly LlmImage[];
  /** Schéma JSON de la réponse attendue (sortie structurée quand le fournisseur l'impose). */
  jsonSchema: Record<string, unknown>;
  maxOutputTokens: number;
  /** Échu quand le délai de la tentative est dépassé. */
  signal: AbortSignal;
}

/** Réponse brute du fournisseur, avant toute validation. */
export interface LlmCompletion {
  text: string;
  /** Modèle qui a répondu (peut différer du modèle demandé : repli en cas de refus). */
  model: string;
  usage: { inputTokens: number; outputTokens: number };
}

/** Accès à un fournisseur ; échec : `LlmError`. */
export interface LlmClient {
  provider: LlmProvider;
  model: string;
  /** Configuration qui influe sur la réponse (fournisseur, adresse, modèle, réglages), jamais la clé : partie de la clé du cache. */
  identity: string;
  complete(request: LlmCompletionRequest): Promise<LlmCompletion>;
}
