/** Données communes au globalSetup et aux tests d'intégration de l'application. */
export const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
export const OTHER_ID = '0b7e2a4c-8d1f-4e3a-b5c6-7d8e9f0a1b2c';
/** Audit de l'instance `review` (saisie de la grille, spec 5.3) : fixture de 4.3, auditrice Camille. */
export const REVIEW_ID = '4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d';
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
  /** Base d'un audit « à relire » que les tests de la grille modifient (spec 5.3). */
  review: string;
}
