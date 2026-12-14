/** Adresses des écrans de la saisie et de son envoi (spec 5.3, §6), des preuves et des images (5.4). */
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
};
