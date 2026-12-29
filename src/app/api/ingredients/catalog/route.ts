import { getAuth, handleRequest } from '../../../../server/http';
import { listIngredients } from '../../../../server/ingredient-management';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  return handleRequest(async () => {
    await getAuth(request);
    return Response.json(await listIngredients(new URL(request.url).searchParams));
  });
}
