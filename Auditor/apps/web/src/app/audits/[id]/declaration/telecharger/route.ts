import { downloadStatement } from '../../../_lib/form-posts.ts';

/** Déclaration d'accessibilité en HTML (spec 5.6, §5.2). */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  return downloadStatement(id);
}
