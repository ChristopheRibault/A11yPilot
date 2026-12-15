import type { ServedFile } from '../../../server/services/index.ts';

/** Réponse d'un fichier servi ; `null` : 404, sans rien dire de la raison. */
export function servedFile(file: ServedFile | null): Response {
  if (file === null) {
    return new Response('Fichier introuvable.', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
    });
  }
  return new Response(file.body.slice(), { status: 200, headers: file.headers });
}
