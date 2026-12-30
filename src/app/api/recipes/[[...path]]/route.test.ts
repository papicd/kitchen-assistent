/** @jest-environment node */

import jwt from 'jsonwebtoken';
import { DELETE, GET, PATCH, POST, PUT } from './route';
import { connectDB } from '../../../../server/db';
import { getJwtSecret } from '../../../../server/http';
import { User } from '../../../../server/models';
import { executeRecipes } from '../../../../server/recipes';

jest.mock('../../../../server/db', () => ({ connectDB: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../../server/models', () => ({ User: { findById: jest.fn() } }));
jest.mock('../../../../server/recipes', () => ({ executeRecipes: jest.fn().mockResolvedValue({ ok: true }) }));

const recipeId = '507f1f77bcf86cd799439012';
const userId = '507f1f77bcf86cd799439013';
const context = (path: string[]) => ({ params: Promise.resolve({ path }) });
const request = (method: string, path: string[], authorization?: string) => new Request(
  `http://localhost/api/recipes/${path.join('/')}?ingredient=crni+luk`,
  { method, headers: authorization === undefined ? {} : { authorization }, ...(method === 'POST' || method === 'PUT' || method === 'PATCH' ? { body: '{}' } : {}) },
);

describe('recipe route authentication', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(User.findById).mockReturnValue({
      select: () => ({ lean: async () => ({ _id: userId, isAdmin: false }) }),
    } as never);
  });

  it.each([[[]], [['browse']], [['user-recipes']], [['types']], [['search']], [[recipeId]], [['by-user', userId]]])(
    'allows guest GET %j', async (path) => {
      const response = await GET(request('GET', path), context(path));
      expect(response.status).toBe(200);
      expect(executeRecipes).toHaveBeenCalledWith('GET', path, expect.any(URLSearchParams), {}, null);
      if (path[0] === 'search') {
        expect(jest.mocked(executeRecipes).mock.calls[0][2].getAll('ingredient')).toEqual(['crni luk']);
      }
    },
  );

  it('passes a verified user to public recipe detail', async () => {
    const token = jwt.sign({ sub: userId }, getJwtSecret(), { algorithm: 'HS256' });
    const response = await GET(request('GET', [recipeId], `Bearer ${token}`), context([recipeId]));
    expect(response.status).toBe(200);
    expect(executeRecipes).toHaveBeenCalledWith('GET', [recipeId], expect.any(URLSearchParams), {}, { id: userId, isAdmin: false, isSuperAdmin: false });
  });

  it.each([[['search']], [[recipeId]], [[]]])('rejects invalid supplied credentials on public GET %j', async (path) => {
    for (const header of ['', 'Bearer invalid', 'Basic invalid', 'Bearer ']) {
      const response = await GET(request('GET', path, header), context(path));
      expect(response.status).toBe(401);
    }
    expect(executeRecipes).not.toHaveBeenCalled();
    expect(connectDB).not.toHaveBeenCalled();
  });

  it('rejects expired tokens and tokens for deleted users on public detail', async () => {
    const expired = jwt.sign({ sub: userId }, getJwtSecret(), { algorithm: 'HS256', expiresIn: -1 });
    const valid = jwt.sign({ sub: userId }, getJwtSecret(), { algorithm: 'HS256' });
    expect((await GET(request('GET', [recipeId], `Bearer ${expired}`), context([recipeId]))).status).toBe(401);
    jest.mocked(User.findById).mockReturnValue({ select: () => ({ lean: async () => null }) } as never);
    expect((await GET(request('GET', [recipeId], `Bearer ${valid}`), context([recipeId]))).status).toBe(401);
    expect(executeRecipes).not.toHaveBeenCalled();
  });

  it.each([
    ['GET', ['mine']], ['GET', ['saved']], ['GET', ['rated']], ['GET', ['not-an-id']],
    ['GET', [recipeId, 'comments']], ['POST', []], ['PUT', [recipeId]], ['DELETE', [recipeId]],
    ['POST', [recipeId, 'comments']], ['POST', [recipeId, 'rating']], ['POST', [recipeId, 'save']],
    ['PATCH', [recipeId, 'comments', recipeId]], ['DELETE', [recipeId, 'comments', recipeId]],
    ['POST', ['types']], ['PATCH', ['types', recipeId]], ['DELETE', ['types', recipeId]],
  ])('denies guest %s %j', async (method, path) => {
    const handlers = { GET, POST, PUT, PATCH, DELETE };
    const response = await handlers[method as keyof typeof handlers](request(method, path), context(path));
    expect(response.status).toBe(401);
    expect(executeRecipes).not.toHaveBeenCalled();
    expect(connectDB).not.toHaveBeenCalled();
  });
});
