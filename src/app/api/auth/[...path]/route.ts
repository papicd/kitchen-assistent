import { routeAuth } from '@/server/auth';

export const runtime = 'nodejs';

type Context = { params: Promise<{ path: string[] }> };

export async function GET(request: Request, { params }: Context): Promise<Response> {
  return routeAuth(request, (await params).path);
}

export async function POST(request: Request, { params }: Context): Promise<Response> {
  return routeAuth(request, (await params).path);
}
