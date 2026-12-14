/** Adresses des écrans de la saisie et de son envoi (spec 5.3, §6). */
export const reviewPaths = {
  grid: (auditId: string, pageId: string) => `/audits/${auditId}/pages/${pageId}`,
  criterion: (auditId: string, pageId: string, criterion: string) =>
    `/audits/${auditId}/pages/${pageId}/criteres/${criterion}`,
  save: (auditId: string, pageId: string, criterion: string) =>
    `/audits/${auditId}/pages/${pageId}/criteres/${criterion}/enregistrer`,
};
