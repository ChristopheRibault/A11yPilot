import { getDataState } from '../../../../../server/context.ts';
import { readAttachmentFile } from '../../../../../server/services/index.ts';
import { servedFile } from '../../../_lib/served-file.ts';

/** Image de l'auditeur (spec 5.4, §6.5). */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; attachmentId: string }> },
): Promise<Response> {
  const { id, attachmentId } = await params;
  const state = getDataState();
  return servedFile(
    state.kind === 'ready' ? await readAttachmentFile(state.context, id, attachmentId) : null,
  );
}
