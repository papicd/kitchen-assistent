import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { connectDB } from './db';
import { User } from './models';
import { isSuperAdmin } from './super-admin';

export class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'HttpError';
  }
}

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret?.trim()) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET is not configured');
  }
  return 'dev-secret-change-me';
}

export async function handleRequest(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof HttpError) {
      return Response.json({ statusCode: error.status, message: error.message }, { status: error.status });
    }
    console.error('Unexpected API error:', error);
    return Response.json({ statusCode: 500, message: 'Internal server error' }, { status: 500 });
  }
}

export function pageParam(query: URLSearchParams, name: string, fallback: number, max = Number.MAX_SAFE_INTEGER) {
  const value = query.get(name);
  if (value === null || value === '') return fallback;
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) throw new HttpError(400, 'Neispravna stranica ili limit');
  return Math.min(Number(value), max);
}

export async function getAuth(request: Request, required = true): Promise<{ id: string; isAdmin: boolean; isSuperAdmin: boolean } | null> {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ') || !authorization.slice(7)) {
    if (!required && !authorization) return null;
    throw new HttpError(401, 'Missing token');
  }
  let payload: jwt.JwtPayload | string;
  const secret = getJwtSecret();
  try {
    payload = jwt.verify(authorization.slice(7), secret, { algorithms: ['HS256'] });
  } catch (error) {
    throw new HttpError(401, error instanceof jwt.TokenExpiredError ? 'Token je istekao' : 'Neispravan token');
  }
  if (typeof payload === 'string' || typeof payload.sub !== 'string' || !mongoose.isValidObjectId(payload.sub)) {
    throw new HttpError(401, 'Neispravan token');
  }
  await connectDB();
  const user = await User.findById(payload.sub).select('isAdmin isSuperAdmin email').lean();
  if (!user) throw new HttpError(401, 'Neispravan token');
  const superAdmin = isSuperAdmin(user);
  return { id: String(user._id), isAdmin: user.isAdmin === true || superAdmin, isSuperAdmin: superAdmin };
}
