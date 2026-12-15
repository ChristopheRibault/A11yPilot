import { handlePost, postStatement } from '../../../../_lib/form-posts.ts';

/** Envoi des informations de la déclaration (spec 5.6, §5). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  return handlePost(request, (formData) => postStatement(id, formData));
}
