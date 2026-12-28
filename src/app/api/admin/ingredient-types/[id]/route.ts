import { readJson, requireAdmin } from '../../../../../server/admin-request';
import { handleRequest } from '../../../../../server/http';
import { deleteIngredientType, updateIngredientType } from '../../../../../server/ingredient-types';

export const runtime = 'nodejs';

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  return handleRequest(async () => {
    const auth = await requireAdmin(request);
    return Response.json(await updateIngredientType((await params).id, await readJson(request), auth.id));
  });
}

export async function DELETE(request: Request, { params }: Context) {
  return handleRequest(async () => {
    const auth = await requireAdmin(request);
    await deleteIngredientType((await params).id, auth.id);
    return Response.json({ success: true });
  });
}
