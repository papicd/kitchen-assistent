/** @jest-environment node */

import { routeAuth } from './auth';
import { User } from './models';

jest.mock('./db', () => ({ connectDB: jest.fn().mockResolvedValue(undefined) }));
jest.mock('./models', () => ({
  User: {
    exists: jest.fn(),
    create: jest.fn(),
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
      isRecommended: false,
    }));
    expect(body.user.isAdmin).toBe(false);
    expect(body.user.isRecommended).toBe(false);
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
});
