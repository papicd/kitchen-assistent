import { readJson, requireAdmin } from '../../../../../server/admin-request';
import { handleRequest } from '../../../../../server/http';
import { assignIngredientType } from '../../../../../server/ingredient-types';

export const runtime = 'nodejs';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleRequest(async () => {
    await requireAdmin(request);
    return Response.json(await assignIngredientType((await params).id, await readJson(request)));
  });
}
