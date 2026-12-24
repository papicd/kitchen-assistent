/** @jest-environment node */

import { routeAuth } from './auth';
import { User } from './models';
import { getJwtSecret } from './http';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

jest.mock('./db', () => ({ connectDB: jest.fn().mockResolvedValue(undefined) }));
jest.mock('./models', () => ({
  User: {
    exists: jest.fn(),
    create: jest.fn(),
    findOne: jest.fn(),
    findById: jest.fn(),
  },
}));

describe('authentication API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('does not allow registration to set privileged fields', async () => {
    jest.mocked(User.exists).mockResolvedValue(null);
    jest.mocked(User.create).mockImplementation(async (input) => ({
      _id: '507f1f77bcf86cd799439011',
      ...input,
    }) as never);

    const request = new Request('http://localhost/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        firstName: 'Ada',
        lastName: 'Cook',
        username: 'ADA',
        email: 'ADA@example.com',
        password: 'password',
        isAdmin: true,
        isSuperAdmin: true,
        isRecommended: true,
      }),
    });

    const response = await routeAuth(request, ['register']);
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(User.create).toHaveBeenCalledWith(expect.objectContaining({
      username: 'ada',
      email: 'ada@example.com',
      isAdmin: false,
      isSuperAdmin: false,
      isRecommended: false,
    }));
    expect(body.user.isAdmin).toBe(false);
    expect(body.user.isSuperAdmin).toBe(false);
    expect(body.user.isRecommended).toBe(false);
    expect(jwt.verify(body.token, getJwtSecret())).toMatchObject({ isAdmin: false, isSuperAdmin: false });
  });

  it.each([' DRAGAN.PAPIC1996@GMAIL.COM ', 'dragan.papic.czv@gmail.com'])('reserves super-admin email %s', async email => {
    const request = new Request('http://localhost/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ firstName: 'Ada', lastName: 'Cook', username: 'ada', email, password: 'password' }),
    });
    expect((await routeAuth(request, ['register'])).status).toBe(403);
    expect(User.create).not.toHaveBeenCalled();
  });

  it('rejects malformed registration bodies', async () => {
    const request = new Request('http://localhost/api/auth/register', {
      method: 'POST',
      body: '{',
    });

    expect((await routeAuth(request, ['register'])).status).toBe(400);
    expect(User.create).not.toHaveBeenCalled();
  });

  it('requires authentication for the current user endpoint', async () => {
    const request = new Request('http://localhost/api/auth/me');

    expect((await routeAuth(request, ['me'])).status).toBe(401);
  });

  it('login includes persisted effective super-admin status in both user and token', async () => {
    const user = {
      _id: '507f1f77bcf86cd799439011', firstName: 'Ada', lastName: 'Cook', username: 'ada',
      email: 'dragan.papic.czv@gmail.com', isAdmin: false, isSuperAdmin: true,
      password: await bcrypt.hash('password', 4),
    };
    jest.mocked(User.findOne).mockResolvedValue(user as never);
    const request = new Request('http://localhost/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'DRAGAN.PAPIC.CZV@GMAIL.COM', password: 'password' }),
    });
    const response = await routeAuth(request, ['login']);
    const data = await response.json();
    expect(response.status).toBe(201);
    expect(data.user).toMatchObject({ isAdmin: true, isSuperAdmin: true });
    expect(jwt.verify(data.token, getJwtSecret())).toMatchObject({ isAdmin: true, isSuperAdmin: true });
  });

  it('me refreshes persisted roles even when the existing token has stale role claims', async () => {
    const user = {
      _id: '507f1f77bcf86cd799439011', firstName: 'Ada', lastName: 'Cook', username: 'ada',
      email: 'dragan.papic.czv@gmail.com', isAdmin: false, isSuperAdmin: true,
    };
    const token = jwt.sign({ sub: user._id, isAdmin: false, isSuperAdmin: false }, getJwtSecret());
    const request = new Request('http://localhost/api/auth/me', { headers: { authorization: `Bearer ${token}` } });
    const findUser = jest.mocked(User.findById);
    findUser.mockReturnValueOnce({ select: () => ({ lean: async () => user }) } as never).mockResolvedValueOnce(user as never);
    const response = await routeAuth(request, ['me']);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ user: { isAdmin: true, isSuperAdmin: true } });

    const revoked = { ...user, isSuperAdmin: false };
    findUser.mockReturnValueOnce({ select: () => ({ lean: async () => revoked }) } as never).mockResolvedValueOnce(revoked as never);
    const next = await routeAuth(request, ['me']);
    expect(await next.json()).toMatchObject({ user: { isAdmin: false, isSuperAdmin: false } });
  });
});
