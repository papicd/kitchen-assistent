import { connectDB } from '../../../../server/db';
import { getAuth, handleRequest, HttpError } from '../../../../server/http';
import { executeUsers } from '../../../../server/users';

export const runtime = 'nodejs';
type Context = { params: Promise<{ path?: string[] }> };

async function dispatch(request: Request, context: Context) {
  return handleRequest(async () => {
    const path = (await context.params).path ?? [];
    const isPublicProfile = request.method === 'GET' && path.length === 1 && path[0] !== 'me' && path[0] !== 'admin';
    let auth;
    if (isPublicProfile) {
      try { auth = await getAuth(request, false); } catch (error) {
        if (!(error instanceof HttpError) || error.status !== 401) throw error;
        auth = null;
      }
    } else auth = await getAuth(request);
    await connectDB();
    let body: Record<string, unknown> = {};
    if (request.method === 'PATCH' && !(path[0] === 'me' && path[1] === 'notifications') ||
        request.method === 'POST' && !(path.length === 2 && path[1] === 'follow')) {
      try {
        const value: unknown = await request.json();
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
        body = value as Record<string, unknown>;
      } catch { throw new HttpError(400, 'Neispravan zahtev'); }
    }
    const result = await executeUsers(request.method, path, new URL(request.url).searchParams, body, auth);
    return Response.json(result, { status: request.method === 'POST' ? 201 : 200 });
  });
}
export const GET = dispatch;
export const POST = dispatch;
export const PATCH = dispatch;
export const DELETE = dispatch;
