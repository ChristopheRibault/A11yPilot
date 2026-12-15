/** Données communes au globalSetup et aux tests d'intégration de l'application. */
export const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
export const OTHER_ID = '0b7e2a4c-8d1f-4e3a-b5c6-7d8e9f0a1b2c';
/** Audit de l'instance `review` (saisie de la grille, spec 5.3) : fixture de 4.3, auditrice Camille. */
export const REVIEW_ID = '4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d';
/**
 * Audit de l'instance `review` pour les preuves (spec 5.4) : fixture de 4.3 dont l'extrait HTML du
 * 1.1 contient un script, et dont la capture du piège clavier existe dans l'entrepôt.
 */
export const EVIDENCE_ID = '5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e';
/** Audit de l'instance `review` passé « terminé » : images en lecture seule (spec 5.4, §6.1). */
export const DONE_ID = '7d8e9f0a-1b2c-4d3e-9f4a-5b6c7d8e9f0a';
/**
 * Audit de l'instance `review` dont chaque critère est décidé (exemple de la spec 5.5, §8 : 86,7 %),
 * encore « à relire » : les tests de la fin d'audit le terminent puis reprennent la relecture.
 */
export const FINISH_ID = '8e9f0a1b-2c3d-4e4f-8a5b-6c7d8e9f0a1b';
/**
 * Audit de l'instance `review` terminé le 14 décembre 2026 à 18:00 (heure de Paris), statuts de
 * l'exemple de la spec 5.5 ; 1.1 de la page-1 détaillé (non-conformités, commentaire, image) : rapport.
 */
export const REPORT_ID = '9f0a1b2c-3d4e-4f5a-9b6c-7d8e9f0a1b2c';
/** Non-conformités du 1.1 de la page-1 de l'audit `REPORT_ID`. */
export const REPORT_NON_CONFORMITIES = [
  {
    description: 'Logo sans alternative textuelle.',
    recommendation: 'Ajouter alt="Maison des associations".',
    impact: 'bloquant',
    quickWin: true,
    source: 'axe/image-alt',
  },
  {
    description: 'Bandeau décoratif annoncé.',
    recommendation: null,
    impact: null,
    quickWin: false,
    source: null,
  },
] as const;

/**
 * Audits de l'instance `review` terminés (statuts de l'exemple de la 5.5), réservés à la déclaration
 * d'accessibilité (spec 5.6) : le premier porte le parcours, le second la reprise du même site.
 */
export const STATEMENT_ID = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
export const STATEMENT_NEXT_ID = '2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a';

/** Audit de l'instance `review` à 21 pages : grille officielle impossible (spec 5.7, §4.4). */
export const LARGE_ID = '3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a7b';

/** Extrait HTML du 1.1 de l'audit `EVIDENCE_ID` : affiché en texte, jamais interprété. */
export const SCRIPT_EXCERPT = '<img class="logo" src="logo.png"><script>alert("preuve")</script>';
/** Image PNG de 1 × 1 pixel. */
export const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/** Audit de l'instance `corrupt` dont la lecture échoue (`StoreCorruptError`). */
export const CORRUPT_ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';

export interface WebServers {
  /** Base remplie : audit « Essai » (2 décisions), audit sans nom plus récent. */
  full: string;
  /** `A11Y_DATA_DIR` sans base. */
  noDatabase: string;
  /** Sans `A11Y_DATA_DIR`. */
  notConfigured: string;
  /** Dossier de données de l'instance `full` (ajout d'un audit pendant les tests). */
  dataDir: string;
  /** Dossier vide, sans base : la création d'un audit la crée (spec 5.2). */
  creation: string;
  creationDataDir: string;
  /** Base dont un audit est illisible (spec 5.2, §6.4). */
  corrupt: string;
  /** Dossier sans base au départ : les tests y posent des bases inutilisables (spec UI.9). */
  states: string;
  statesDataDir: string;
  /** Base d'un audit « à relire » que les tests de la grille modifient (spec 5.3). */
  review: string;
  /** Dossier de données de l'instance `review` (fichiers des images, spec 5.4). */
  reviewDataDir: string;
}
