import { readJson, requireAdmin } from '../../../../../server/admin-request';
import { handleRequest } from '../../../../../server/http';
import { deleteIngredient, updateIngredient } from '../../../../../server/ingredient-management';
import { assignIngredientType } from '../../../../../server/ingredient-types';

export const runtime = 'nodejs';

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  return handleRequest(async () => {
    await requireAdmin(request);
    return Response.json(await assignIngredientType((await params).id, await readJson(request)));
  });
}

export async function PUT(request: Request, { params }: Context) {
  return handleRequest(async () => {
    const auth = await requireAdmin(request);
    return Response.json(await updateIngredient((await params).id, await readJson(request), auth.id));
  });
}

export async function DELETE(request: Request, { params }: Context) {
  return handleRequest(async () => {
    const auth = await requireAdmin(request);
    await deleteIngredient((await params).id, auth.id);
    return Response.json({ success: true });
  });
}
