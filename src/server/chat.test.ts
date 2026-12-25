/** @jest-environment node */

import { executeChat } from './chat';
import { User } from './models';

jest.mock('./models', () => ({ Message: {}, User: { find: jest.fn() } }));

const currentId = '507f1f77bcf86cd799439011';
type Row = { _id: string; firstName: string; lastName: string; username: string; avatarUrl?: string | null; email: string };
type Filter = {
  _id: { $ne: { toString(): string } };
  $or?: Array<Record<string, { $regex?: string; $options?: string; $regexMatch?: { regex: string } }>>;
};

function mockUsers(rows: Row[]) {
  const select = jest.fn();
  const sort = jest.fn();
  const skip = jest.fn();
  const limit = jest.fn();
  jest.mocked(User.find).mockImplementation(((filter: Filter) => {
    let matches = rows.filter(row => row._id !== String(filter._id.$ne));
    if (filter.$or) {
      matches = matches.filter(row => filter.$or!.some(condition => {
        const [key, spec] = Object.entries(condition)[0];
        const regex = new RegExp(key === '$expr' ? spec.$regexMatch!.regex : spec.$regex!, 'i');
        return regex.test(key === '$expr' ? `${row.firstName} ${row.lastName}` : row[key as 'firstName' | 'lastName' | 'username']);
      }));
    }
    return { select: select.mockImplementation(() => ({
      sort: sort.mockImplementation((order: Record<string, number>) => {
        matches.sort((a, b) => {
          for (const key of Object.keys(order) as Array<'firstName' | 'lastName' | 'username' | '_id'>) {
            if (a[key] < b[key]) return -1;
            if (a[key] > b[key]) return 1;
          }
          return 0;
        });
        return { skip: skip.mockImplementation((offset: number) => ({
          limit: limit.mockImplementation((count: number) => ({ lean: async () => matches.slice(offset, offset + count) })),
        })) };
      }),
    })) };
  }) as never);
  return { select, sort, skip, limit };
}

function recipients(params = '') {
  return executeChat('GET', ['recipients'], new URLSearchParams(params), {}, currentId);
}

const rows: Row[] = [
  { _id: currentId, firstName: 'Ada', lastName: 'Current', username: 'self', email: 'private' },
  { _id: '507f1f77bcf86cd799439013', firstName: 'Čedomir', lastName: 'Živković', username: 'chef', avatarUrl: '/avatar', email: 'private' },
  { _id: '507f1f77bcf86cd799439012', firstName: 'Ana', lastName: 'Đurić', username: 'secer', email: 'private' },
];

beforeEach(() => jest.clearAllMocks());

describe('chat recipients', () => {
  it('excludes the current user, projects public fields and paginates deterministically', async () => {
    const calls = mockUsers(rows);
    await expect(recipients('page=1&limit=1')).resolves.toEqual({
      items: [{ id: rows[2]._id, firstName: 'Ana', lastName: 'Đurić', username: 'secer', avatarUrl: null }],
      hasMore: true,
    });
    await expect(recipients('page=2&limit=1')).resolves.toEqual({
      items: [{ id: rows[1]._id, firstName: 'Čedomir', lastName: 'Živković', username: 'chef', avatarUrl: '/avatar' }],
      hasMore: false,
    });
    expect(jest.mocked(User.find).mock.calls[0][0]).toMatchObject({ _id: { $ne: expect.anything() } });
    expect(String((jest.mocked(User.find).mock.calls[0][0] as unknown as Filter)._id.$ne)).toBe(currentId);
    expect(calls.select).toHaveBeenCalledWith('firstName lastName username avatarUrl');
    expect(calls.sort).toHaveBeenCalledWith({ firstName: 1, lastName: 1, username: 1, _id: 1 });
    expect(calls.skip).toHaveBeenNthCalledWith(2, 1);
    expect(calls.limit).toHaveBeenCalledWith(2);
  });

  it.each([
    ['cedomir', rows[1]._id], ['zivkovic', rows[1]._id], ['CHEF', rows[1]._id],
    ['  cedomir   zivkovic  ', rows[1]._id], ['djuric', rows[2]._id], ['šećer', rows[2]._id],
  ])('searches names and username accent-insensitively: %s', async (text, id) => {
    mockUsers(rows);
    const params = new URLSearchParams({ query: text });
    await expect(recipients(params.toString())).resolves.toMatchObject({ items: [{ id }], hasMore: false });
  });

  it('treats search metacharacters literally and returns empty results', async () => {
    mockUsers(rows);
    await expect(recipients(new URLSearchParams({ query: '.*' }).toString())).resolves.toEqual({ items: [], hasMore: false });
  });

  it('uses the id as a tie-breaker across pages and ignores whitespace-only search', async () => {
    mockUsers([
      { ...rows[2], _id: '507f1f77bcf86cd799439014' },
      rows[2],
    ]);
    await expect(recipients('query=+++&limit=1')).resolves.toMatchObject({
      items: [{ id: rows[2]._id }], hasMore: true,
    });
    await expect(recipients('page=2&limit=1')).resolves.toMatchObject({
      items: [{ id: '507f1f77bcf86cd799439014' }], hasMore: false,
    });
    expect(jest.mocked(User.find).mock.calls[0][0]).not.toHaveProperty('$or');
  });

  it('uses the default limit and caps the requested limit', async () => {
    const calls = mockUsers(rows);
    await recipients();
    await recipients('page=2&limit=100');
    expect(calls.limit).toHaveBeenNthCalledWith(1, 21);
    expect(calls.limit).toHaveBeenNthCalledWith(2, 51);
    expect(calls.skip).toHaveBeenNthCalledWith(1, 0);
    expect(calls.skip).toHaveBeenNthCalledWith(2, 50);
  });

  it.each(['page=0', 'page=', 'page=-1', 'page=1.5', 'limit=0', 'limit=x', 'limit=9007199254740992', 'page=9007199254740991&limit=50'])(
    'rejects invalid pagination %s before querying', async params => {
      await expect(recipients(params)).rejects.toMatchObject({ status: 400 });
      expect(User.find).not.toHaveBeenCalled();
    },
  );
});
