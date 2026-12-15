import { downloadGrid } from '../../../_lib/form-posts.ts';

/** Grille d'audit officielle, au format ODS (spec 5.7, §6.1). */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  return downloadGrid(id);
}
