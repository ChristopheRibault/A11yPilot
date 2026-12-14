import { handleUpload, imageTooLarge, postAddImage } from '../../../../../../_lib/form-posts.ts';

/** Ajout d'une image de l'auditeur (spec 5.4, §6.4). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; pageId: string; criterion: string }> },
): Promise<Response> {
  const { id, pageId, criterion } = await params;
  return handleUpload(
    request,
    () => imageTooLarge(id, pageId, criterion),
    (formData) => postAddImage(id, pageId, criterion, formData),
  );
}
