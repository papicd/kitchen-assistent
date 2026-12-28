import { getAuth, handleRequest, HttpError } from '../../../../server/http';
import { listIngredientReviews, resolveIngredientReview } from '../../../../server/ingredient-review';

export const runtime = 'nodejs';

async function requireAdmin(request: Request) {
  const auth = await getAuth(request);
  if (!auth?.isAdmin) throw new HttpError(403, 'Forbidden');
  return auth;
}

export async function GET(request: Request) {
  return handleRequest(async () => {
    await requireAdmin(request);
    return Response.json(await listIngredientReviews());
  });
}

export async function PATCH(request: Request) {
  return handleRequest(async () => {
    const auth = await requireAdmin(request);
    let body: unknown;
    try { body = await request.json(); } catch { throw new HttpError(400, 'Invalid JSON'); }
    const id = body && typeof body === 'object' && 'id' in body ? body.id : undefined;
    await resolveIngredientReview(id, body, auth.id);
    return Response.json({ success: true });
  });
}
