import { handlePost, postReview } from '../../../../../../_lib/form-posts.ts';

/** Envoi de la saisie d'un critère (spec 5.3, §6.3). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; pageId: string; criterion: string }> },
): Promise<Response> {
  const { id, pageId, criterion } = await params;
  return handlePost(request, (formData) => postReview(id, pageId, criterion, formData));
}
