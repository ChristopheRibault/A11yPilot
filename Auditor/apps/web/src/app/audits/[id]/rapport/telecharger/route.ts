import { downloadReport } from '../../../_lib/form-posts.ts';

/** Rapport d'audit en un seul fichier HTML (spec 5.7, §6.1). */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  return downloadReport(id);
}
