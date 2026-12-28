import { connectDB } from '../../../../server/db';
import { getAuth, handleRequest, HttpError } from '../../../../server/http';
import { executeRecipes } from '../../../../server/recipes';

export const runtime = 'nodejs';

type Context = { params: Promise<{ path?: string[] }> };

async function dispatch(request: Request, context: Context) {
  return handleRequest(async () => {
    const path = (await context.params).path ?? [];
    const method = request.method;
    const isPublic = method === 'GET' && (
      path.length === 0 ||
      (path.length === 1 && (['browse', 'types', 'search', 'user-recipes'].includes(path[0]) || /^[a-f\d]{24}$/i.test(path[0]))) ||
      (path.length === 2 && path[0] === 'by-user')
    );
    if (request.headers.has('authorization') && !request.headers.get('authorization')) {
      throw new HttpError(401, 'Missing token');
    }
    const auth = await getAuth(request, !isPublic);
    if (path[0] === 'types' && (
      (method === 'POST' && path.length === 1) ||
      ((method === 'PATCH' || method === 'DELETE') && path.length === 2)
    ) && !auth?.isAdmin) {
      throw new HttpError(403, 'Samo admin moze da menja tipove recepta');
    }
    await connectDB();
    let body: Record<string, unknown> = {};
    if ((method === 'POST' && !(path.length === 2 && path[1] === 'save')) || method === 'PUT' || method === 'PATCH') {
      try {
        const value: unknown = await request.json();
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid body');
        body = value as Record<string, unknown>;
      } catch {
        throw new HttpError(400, 'Neispravan zahtev');
      }
    }
    const result = await executeRecipes(method, path, new URL(request.url).searchParams, body, auth);
    return Response.json(result, { status: method === 'POST' ? 201 : 200 });
  });
}

export const GET = dispatch;
export const POST = dispatch;
export const PUT = dispatch;
export const PATCH = dispatch;
export const DELETE = dispatch;
