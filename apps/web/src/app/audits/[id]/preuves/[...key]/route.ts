import { getDataState } from '../../../../../server/context.ts';
import { readEvidenceFile } from '../../../../../server/services/index.ts';
import { servedFile } from '../../../_lib/served-file.ts';

/** Fichier de preuve de l'outil, cité par la base pour cet audit (spec 5.4, §4.1). */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; key: string[] }> },
): Promise<Response> {
  const { id, key } = await params;
  const state = getDataState();
  return servedFile(state.kind === 'ready' ? await readEvidenceFile(state.context, id, key) : null);
}
