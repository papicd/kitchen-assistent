import { readJson, requireAdmin } from '../../../../server/admin-request';
import { handleRequest } from '../../../../server/http';
import { listIngredientReviews, resolveIngredientReview } from '../../../../server/ingredient-review';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  return handleRequest(async () => {
    await requireAdmin(request);
    return Response.json(await listIngredientReviews());
  });
}

export async function PATCH(request: Request) {
  return handleRequest(async () => {
    const auth = await requireAdmin(request);
    const body = await readJson(request);
    const id = body && typeof body === 'object' && 'id' in body ? body.id : undefined;
    await resolveIngredientReview(id, body, auth.id);
    return Response.json({ success: true });
  });
}
