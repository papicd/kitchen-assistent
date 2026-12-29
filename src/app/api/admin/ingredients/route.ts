import { readJson, requireAdmin } from '../../../../server/admin-request';
import { handleRequest } from '../../../../server/http';
import { createIngredient } from '../../../../server/ingredient-management';
import { listCatalogIngredients } from '../../../../server/ingredient-types';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  return handleRequest(async () => {
    await requireAdmin(request);
    return Response.json(await listCatalogIngredients(new URL(request.url).searchParams));
  });
}

export async function POST(request: Request) {
  return handleRequest(async () => {
    const auth = await requireAdmin(request);
    return Response.json(await createIngredient(await readJson(request), auth.id), { status: 201 });
  });
}
