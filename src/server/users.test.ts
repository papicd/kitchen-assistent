/** @jest-environment node */

import jwt from 'jsonwebtoken';
import { getAuth } from './http';
import { executeUsers } from './users';
import { Recipe, User } from './models';

jest.mock('./db', () => ({ connectDB: jest.fn().mockResolvedValue(undefined) }));
jest.mock('./models', () => ({
  AuditLog: { create: jest.fn() },
  Notification: {},
  Recipe: { aggregate: jest.fn(), countDocuments: jest.fn() },
  User: {
    collection: { name: 'users' },
    findById: jest.fn(),
    findOneAndUpdate: jest.fn(),
    exists: jest.fn(),
  },
}));

const id = '507f1f77bcf86cd799439011';
const otherId = '507f1f77bcf86cd799439012';
const ordinary = { id, isAdmin: false, isSuperAdmin: false };
const admin = { id, isAdmin: true, isSuperAdmin: false };
const superAdmin = { id, isAdmin: true, isSuperAdmin: true };
const query = new URLSearchParams();

beforeEach(() => jest.clearAllMocks());

describe('super-admin authorization', () => {
  it('derives privileges from the current database record, not token claims', async () => {
    const token = jwt.sign({ sub: id, isAdmin: true, isSuperAdmin: true }, 'dev-secret-change-me');
    const request = new Request('http://localhost/api/users/admin/comments', { headers: { authorization: `Bearer ${token}` } });
    const lean = jest.fn().mockResolvedValue({ _id: id, isAdmin: false, isSuperAdmin: false, email: 'dragan.papic1996@gmail.com' });
    jest.mocked(User.findById).mockReturnValue({ select: () => ({ lean }) } as never);
    await expect(getAuth(request)).resolves.toEqual(ordinary);
    lean.mockResolvedValue({ _id: id, isAdmin: false, isSuperAdmin: true, email: ' DRAGAN.PAPIC1996@GMAIL.COM ' });
    await expect(getAuth(request)).resolves.toEqual(superAdmin);
    lean.mockResolvedValue({ _id: id, isAdmin: false, isSuperAdmin: true, email: 'other@example.com' });
    await expect(getAuth(request)).resolves.toEqual(ordinary);
    lean.mockResolvedValue(null);
    await expect(getAuth(request)).rejects.toMatchObject({ status: 401 });
  });

  it.each([null, ordinary, admin])('rejects comments access for non-super-admin %#', async auth => {
    await expect(executeUsers('GET', ['admin', 'comments'], query, {}, auth)).rejects.toMatchObject({ status: auth ? 403 : 401 });
    expect(Recipe.aggregate).not.toHaveBeenCalled();
  });

  it('atomically prevents removing super-admin status even by another super admin', async () => {
    jest.mocked(User.findOneAndUpdate).mockResolvedValue(null);
    jest.mocked(User.findById).mockReturnValue({ select: () => ({ lean: async () => ({ username: 'admin' }) }) } as never);
    jest.mocked(User.exists).mockResolvedValue({ _id: otherId } as never);
    await expect(executeUsers('PATCH', [otherId, 'admin'], query, { isAdmin: false }, superAdmin)).rejects.toMatchObject({ status: 403 });
    expect(User.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: expect.anything(), isSuperAdmin: { $ne: true } },
      { $set: { isAdmin: false } },
      { returnDocument: 'after' },
    );
  });

  it('still permits admins to remove an ordinary admin', async () => {
    jest.mocked(User.findOneAndUpdate).mockResolvedValue({ _id: otherId, firstName: 'Ada', lastName: 'Cook', username: 'ada', email: 'ada@example.com', isAdmin: false } as never);
    jest.mocked(User.findById).mockReturnValue({ select: () => ({ lean: async () => ({ username: 'admin' }) }) } as never);
    jest.mocked(Recipe.countDocuments).mockResolvedValue(0 as never);
    await expect(executeUsers('PATCH', [otherId, 'admin'], query, { isAdmin: false }, admin)).resolves.toMatchObject({ isAdmin: false, isSuperAdmin: false });
  });

  it.each([
    ['ordinary@example.com', false, 'DRAGAN.PAPIC1996@GMAIL.COM'],
    ['dragan.papic1996@gmail.com', true, 'ordinary@example.com'],
    ['dragan.papic.czv@gmail.com', false, 'ordinary@example.com'],
  ])('does not allow protected email reassignment', async (email, flagged, nextEmail) => {
    const user = { _id: id, email, isSuperAdmin: flagged, save: jest.fn() };
    jest.mocked(User.findById).mockResolvedValue(user as never);
    await expect(executeUsers('PATCH', ['me'], query, { email: nextEmail, isSuperAdmin: true }, ordinary)).rejects.toMatchObject({ status: 403 });
    expect(user.save).not.toHaveBeenCalled();
  });

  it('ignores submitted privileged fields during normal profile edits', async () => {
    const user = { _id: id, email: 'ordinary@example.com', firstName: 'Ada', lastName: 'Cook', username: 'ada', isAdmin: false, isSuperAdmin: false, save: jest.fn() };
    jest.mocked(User.findById).mockResolvedValue(user as never);
    const result = await executeUsers('PATCH', ['me'], query, { firstName: 'Alice', isAdmin: true, isSuperAdmin: true }, ordinary);
    expect(result).toMatchObject({ user: { firstName: 'Alice', isAdmin: false, isSuperAdmin: false } });
    expect(user.isSuperAdmin).toBe(false);
  });
});

describe('global comments feed', () => {
  it('orders newer comments first and uses recipe and array position to break timestamp ties across pages', async () => {
    const sameDate = new Date('2025-01-02T00:00:00Z');
    const rows = [
      { _id: id, title: 'A', commentIndex: 0, comments: { text: 'old' }, date: new Date('2025-01-01T00:00:00Z') },
      { _id: id, title: 'A', commentIndex: 0, comments: { text: 'tie-a' }, date: sameDate },
      { _id: otherId, title: 'B', commentIndex: 0, comments: { text: 'tie-b-0' }, date: sameDate },
      { _id: otherId, title: 'B', commentIndex: 1, comments: { text: 'tie-b-1' }, date: sameDate },
    ];
    jest.mocked(Recipe.aggregate).mockImplementation((pipeline: unknown) => {
      const stages = pipeline as Array<{ $sort?: Record<string, number>; $facet?: { items: Array<{ $skip?: number; $limit?: number }> } }>;
      const sort = stages.find(stage => stage.$sort)?.$sort;
      const items = stages.find(stage => stage.$facet)?.$facet?.items ?? [];
      const sorted = [...rows].sort((a, b) => {
        for (const [key, direction] of Object.entries(sort ?? {})) {
          const first = a[key as 'date' | '_id' | 'commentIndex'];
          const second = b[key as 'date' | '_id' | 'commentIndex'];
          if (first < second) return -direction;
          if (first > second) return direction;
        }
        return 0;
      });
      const skip = items.find(stage => stage.$skip !== undefined)?.$skip ?? 0;
      const limit = items.find(stage => stage.$limit !== undefined)?.$limit ?? rows.length;
      return Promise.resolve([{ items: sorted.slice(skip, skip + limit), count: [{ total: rows.length }] }]) as never;
    });
    const first = await executeUsers('GET', ['admin', 'comments'], new URLSearchParams('page=1&limit=2'), {}, superAdmin) as { items: { text: string }[] };
    const second = await executeUsers('GET', ['admin', 'comments'], new URLSearchParams('page=2&limit=2'), {}, superAdmin) as { items: { text: string }[] };
    expect(first.items.map(item => item.text)).toEqual(['tie-b-1', 'tie-b-0']);
    expect(second.items.map(item => item.text)).toEqual(['tie-a', 'old']);
  });

  it('uses deterministic date and tie-break ordering before pagination and joins authors', async () => {
    const createdAt = new Date('2025-01-02T00:00:00Z');
    jest.mocked(Recipe.aggregate).mockResolvedValue([{
      count: [{ total: 3 }],
      items: [{ _id: otherId, title: 'Pasta', commentIndex: 1, comments: { text: 'Second', userId: id }, date: createdAt, author: [] }],
    }] as never);
    const result = await executeUsers('GET', ['admin', 'comments'], new URLSearchParams('page=2&limit=1'), {}, superAdmin);
    expect(Recipe.aggregate).toHaveBeenCalledWith(expect.arrayContaining([
      { $sort: { date: -1, _id: -1, commentIndex: -1 } },
      expect.objectContaining({ $facet: expect.objectContaining({
        items: expect.arrayContaining([{ $skip: 1 }, { $limit: 1 }, expect.objectContaining({ $lookup: expect.any(Object) })]),
      }) }),
    ]));
    expect(result).toMatchObject({
      items: [{ id: `${otherId}:1`, text: 'Second', createdAt: createdAt.toISOString(), author: { id, username: 'korisnik' }, recipe: { id: otherId, title: 'Pasta' } }],
      total: 3, page: 2, limit: 1, totalPages: 3, hasMore: true,
    });
  });

  it('returns a joined author and a stable comment id', async () => {
    jest.mocked(Recipe.aggregate).mockResolvedValue([{
      count: [{ total: 1 }],
      items: [{
        _id: otherId, title: 'Pasta', commentIndex: 0,
        comments: { _id: id, text: 'Tasty', userId: id }, date: new Date(0),
        author: [{ _id: id, firstName: 'Ada', lastName: 'Cook', username: 'ada', email: 'ada@example.com' }],
      }],
    }] as never);
    await expect(executeUsers('GET', ['admin', 'comments'], query, {}, superAdmin)).resolves.toMatchObject({
      items: [{ id, author: { id, username: 'ada' }, recipe: { id: otherId, title: 'Pasta' } }],
      total: 1, totalPages: 1, hasMore: false,
    });
  });

  it.each(['page=0', 'limit=x', 'page=9007199254740991&limit=100'])('rejects invalid pagination %s', async params => {
    await expect(executeUsers('GET', ['admin', 'comments'], new URLSearchParams(params), {}, superAdmin)).rejects.toMatchObject({ status: 400 });
  });
});
