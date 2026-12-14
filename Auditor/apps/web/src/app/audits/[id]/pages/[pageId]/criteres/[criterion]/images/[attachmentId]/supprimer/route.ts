import { handlePost, postRemoveImage } from '../../../../../../../../_lib/form-posts.ts';

/** Suppression d'une image de l'auditeur (spec 5.4, §6.4). */
export async function POST(
  request: Request,
  {
    params,
  }: { params: Promise<{ id: string; pageId: string; criterion: string; attachmentId: string }> },
): Promise<Response> {
  const { id, pageId, criterion, attachmentId } = await params;
  return handlePost(request, () => postRemoveImage(id, pageId, criterion, attachmentId));
}
