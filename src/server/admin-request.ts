import { getAuth, HttpError } from './http';

export async function requireAdmin(request: Request) {
  const auth = await getAuth(request);
  if (!auth?.isAdmin) throw new HttpError(403, 'Samo admin ima pristup ovoj akciji');
  return auth;
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, 'Neispravan zahtev');
  }
}
