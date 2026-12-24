import { connectDB } from '../../../../server/db';
import { getAuth, handleRequest, HttpError } from '../../../../server/http';
import { executeChat } from '../../../../server/chat';

export const runtime = 'nodejs';
type Context = { params: Promise<{ path?: string[] }> };

async function dispatch(request: Request, context: Context) {
  return handleRequest(async () => {
    const auth = await getAuth(request);
    await connectDB();
    let body: Record<string, unknown> = {};
    if (request.method === 'POST') {
      try {
        const value: unknown = await request.json();
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
        body = value as Record<string, unknown>;
      } catch {
        throw new HttpError(400, 'Neispravan zahtev');
      }
    }
    const result = await executeChat(request.method, (await context.params).path ?? [], new URL(request.url).searchParams, body, auth!.id);
    return Response.json(result, { status: request.method === 'POST' ? 201 : 200 });
  });
}

export const GET = dispatch;
export const POST = dispatch;
