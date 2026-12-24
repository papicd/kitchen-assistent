import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import { connectDB } from './db';
import { getAuth, getJwtSecret, handleRequest, HttpError } from './http';
import { User } from './models';
import { isReservedEmail, isSuperAdmin } from './super-admin';

type PublicUserInput = {
  _id: unknown;
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  isAdmin?: boolean;
  isSuperAdmin?: boolean;
  isRecommended?: boolean;
  avatarUrl?: string | null;
};

function publicUser(user: PublicUserInput) {
  return {
    id: String(user._id),
    firstName: user.firstName,
    lastName: user.lastName,
    username: user.username,
    email: user.email,
    isAdmin: user.isAdmin === true || isSuperAdmin(user),
    isSuperAdmin: isSuperAdmin(user),
    isRecommended: user.isRecommended ?? false,
    avatarUrl: user.avatarUrl ?? null,
  };
}

function authResponse(user: PublicUserInput) {
  const result = publicUser(user);
  const token = jwt.sign({
    sub: result.id,
    firstName: result.firstName,
    lastName: result.lastName,
    username: result.username,
    email: result.email,
    isAdmin: result.isAdmin,
    isSuperAdmin: result.isSuperAdmin,
    isRecommended: result.isRecommended,
    avatarUrl: result.avatarUrl,
  }, getJwtSecret(), { expiresIn: '1d', algorithm: 'HS256' });
  return { token, user: result };
}

async function body(request: Request): Promise<Record<string, unknown>> {
  try {
    const data: unknown = await request.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'Invalid request body');
  }
}

function field(data: Record<string, unknown>, key: string): string {
  return typeof data[key] === 'string' ? data[key] : '';
}

function hashResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function smtpConfig() {
  const host = process.env.SMTP_HOST?.trim();
  const portValue = process.env.SMTP_PORT ?? '587';
  const port = Number(portValue);
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass?.trim() || !portValue.trim() || !Number.isInteger(port) || port < 1 || port > 65535) {
    if (process.env.NODE_ENV === 'production') throw new Error('SMTP is not configured');
    return null;
  }
  return { host, port, user, pass };
}

async function sendResetEmail(email: string, resetUrl: string, config: ReturnType<typeof smtpConfig>): Promise<void> {
  if (!config) {
    console.warn(`SMTP nije konfigurisan. Reset link za ${email}: ${resetUrl}`);
    return;
  }
  const { host, port, user, pass } = config;
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE === 'true' || port === 465,
    auth: { user, pass },
  });
  await transporter.sendMail({
    from: process.env.CONTACT_FROM_EMAIL?.trim() ?? user,
    to: email,
    subject: 'Reset lozinke - Šta pojesti',
    text: `Primili smo zahtev za reset lozinke. Otvorite sledeci link:\n\n${resetUrl}\n\nAko niste trazili reset lozinke, ignorisite ovu poruku.`,
    html: `<p>Primili smo zahtev za reset lozinke.</p><p><a href="${resetUrl}">Kliknite ovde da postavite novu lozinku</a></p><p>Ako niste trazili reset lozinke, slobodno ignorisite ovu poruku.</p>`,
  });
}

async function register(request: Request): Promise<Response> {
  const input = await body(request);
  const firstName = field(input, 'firstName').trim();
  const lastName = field(input, 'lastName').trim();
  const username = field(input, 'username').trim().toLowerCase();
  const email = field(input, 'email').trim().toLowerCase();
  const password = field(input, 'password');
  if (!firstName || !lastName || !username || !email || !password) {
    throw new HttpError(400, 'Missing required fields');
  }
  if (isReservedEmail(email)) throw new HttpError(403, 'Email je rezervisan');
  getJwtSecret();
  await connectDB();
  if (await User.exists({ $or: [{ email }, { username }] })) {
    throw new HttpError(409, 'Email or username is already in use');
  }
  try {
    const user = await User.create({
      firstName, lastName, username, email,
      password: await bcrypt.hash(password, 10),
      isAdmin: false,
      isSuperAdmin: false,
      isRecommended: false,
    });
    return Response.json(authResponse(user), { status: 201 });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
      throw new HttpError(409, 'Email or username is already in use');
    }
    throw error;
  }
}

async function login(request: Request): Promise<Response> {
  const input = await body(request);
  const email = field(input, 'email').toLowerCase().trim();
  const password = field(input, 'password');
  if (!email || !password) throw new HttpError(401, 'Invalid email or password');
  getJwtSecret();
  await connectDB();
  const user = await User.findOne({ email });
  if (!user || !(await bcrypt.compare(password, user.password))) {
    throw new HttpError(401, 'Invalid email or password');
  }
  return Response.json(authResponse(user), { status: 201 });
}

async function forgotPassword(request: Request): Promise<Response> {
  const input = await body(request);
  const email = field(input, 'email').toLowerCase().trim();
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, 'Email nije ispravan');
  const config = smtpConfig();
  await connectDB();
  const user = await User.findOne({ email });
  if (!user) return Response.json({ success: true }, { status: 201 });
  const token = randomBytes(32).toString('hex');
  const baseUrl = process.env.PASSWORD_RESET_URL?.trim() || 'http://localhost:3000/reset-password';
  const resetUrl = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
  await User.updateOne({ _id: user._id }, { $set: {
    passwordResetTokenHash: hashResetToken(token),
    passwordResetExpiresAt: new Date(Date.now() + 30 * 60 * 1000),
  } });
  try {
    await sendResetEmail(email, resetUrl, config);
  } catch (error) {
    await User.updateOne({ _id: user._id, passwordResetTokenHash: hashResetToken(token) }, {
      $set: { passwordResetTokenHash: null, passwordResetExpiresAt: null },
    });
    throw error;
  }
  const allowDevLink = process.env.NODE_ENV !== 'production' && (process.env.ENABLE_DEV_PASSWORD_RESET_LINK ?? 'true') !== 'false';
  return Response.json(allowDevLink ? { success: true, devResetLink: resetUrl } : { success: true }, { status: 201 });
}

async function resetPassword(request: Request): Promise<Response> {
  const input = await body(request);
  const token = field(input, 'token').trim();
  const password = field(input, 'newPassword');
  if (!token) throw new HttpError(400, 'Reset token je obavezan');
  if (password.length < 2) throw new HttpError(400, 'Nova lozinka mora imati najmanje 2 karaktera');
  await connectDB();
  const result = await User.updateOne({
    passwordResetTokenHash: hashResetToken(token),
    passwordResetExpiresAt: { $gt: new Date() },
  }, { $set: {
    password: await bcrypt.hash(password, 10),
    passwordResetTokenHash: null,
    passwordResetExpiresAt: null,
  } });
  if (!result.matchedCount) throw new HttpError(400, 'Reset link nije ispravan ili je istekao');
  return Response.json({ success: true }, { status: 201 });
}

export async function routeAuth(request: Request, segments: string[]): Promise<Response> {
  return handleRequest(async () => {
    if (segments.length !== 1) throw new HttpError(404, 'Not found');
    if (request.method === 'POST') {
      switch (segments[0]) {
        case 'register': return register(request);
        case 'login': return login(request);
        case 'forgot-password': return forgotPassword(request);
        case 'reset-password': return resetPassword(request);
      }
    }
    if (request.method === 'GET' && segments[0] === 'me') {
      const auth = await getAuth(request);
      const user = await User.findById(auth!.id);
      if (!user) throw new HttpError(401, 'Neispravan token');
      return Response.json({ user: publicUser(user) });
    }
    throw new HttpError(404, 'Not found');
  });
}
