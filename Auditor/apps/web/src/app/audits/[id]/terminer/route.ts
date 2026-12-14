import { handlePost, postFinish } from '../../_lib/form-posts.ts';

/** « Terminer l’audit » (spec 5.5, §5.1). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  return handlePost(request, () => postFinish(id));
}
