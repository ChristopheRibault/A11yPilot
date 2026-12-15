/**
 * Adresses des écrans de la saisie et de son envoi (spec 5.3, §6), des preuves et des images (5.4),
 * de la fin d'audit et du rapport (5.5).
 */
export const reviewPaths = {
  grid: (auditId: string, pageId: string) => `/audits/${auditId}/pages/${pageId}`,
  criterion: (auditId: string, pageId: string, criterion: string) =>
    `/audits/${auditId}/pages/${pageId}/criteres/${criterion}`,
  save: (auditId: string, pageId: string, criterion: string) =>
    `/audits/${auditId}/pages/${pageId}/criteres/${criterion}/enregistrer`,
  unmapped: (auditId: string, pageId: string) => `/audits/${auditId}/pages/${pageId}/hors-grille`,
  /** Fichier de l'outil (`page-1/keyboard/piege.png`). */
  evidence: (auditId: string, key: string) => `/audits/${auditId}/preuves/${key}`,
  addAttachment: (auditId: string, pageId: string, criterion: string) =>
    `/audits/${auditId}/pages/${pageId}/criteres/${criterion}/images`,
  deleteAttachment: (auditId: string, pageId: string, criterion: string, attachmentId: number) =>
    `/audits/${auditId}/pages/${pageId}/criteres/${criterion}/images/${attachmentId}/supprimer`,
  attachment: (auditId: string, attachmentId: number) =>
    `/audits/${auditId}/images/${attachmentId}`,
  /** Fin d'audit et rapport (spec 5.5, §5). */
  finish: (auditId: string) => `/audits/${auditId}/terminer`,
  reopen: (auditId: string) => `/audits/${auditId}/reprendre`,
  report: (auditId: string) => `/audits/${auditId}/rapport`,
  /** Grille officielle (spec 5.7, §6.1). */
  downloadGrid: (auditId: string) => `/audits/${auditId}/rapport/grille`,
  /** Rapport HTML autonome (spec 5.7, §6.1). */
  downloadReport: (auditId: string) => `/audits/${auditId}/rapport/telecharger`,
  /** Déclaration d'accessibilité (spec 5.6, §5). */
  statement: (auditId: string) => `/audits/${auditId}/declaration`,
  editStatement: (auditId: string) => `/audits/${auditId}/declaration/modifier`,
  saveStatement: (auditId: string) => `/audits/${auditId}/declaration/modifier/envoi`,
  downloadStatement: (auditId: string) => `/audits/${auditId}/declaration/telecharger`,
};
