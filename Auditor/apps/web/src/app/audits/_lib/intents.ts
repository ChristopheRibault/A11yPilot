// Valeurs des boutons d'envoi secondaires (`name="intent"`), sans dépendance serveur : les
// composants clients les importent aussi.

/** Valeur du bouton « Ajouter une page » (`name="intent"`). */
export const ADD_PAGE_INTENT = 'ajouter-page';

/** Valeurs des boutons d'une ligne de pages, lues par `parseRowIntent` (spec UI.2, §9.3). */
export const rowIntent = {
  remove: (index: number) => `retirer:${index}`,
  up: (index: number) => `monter:${index}`,
  down: (index: number) => `descendre:${index}`,
};
