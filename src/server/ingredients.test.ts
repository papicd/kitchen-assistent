/** @jest-environment node */

import { GET } from '../app/api/ingredients/route';
import { connectDB } from './db';
import { Ingredient } from './models';

jest.mock('./db', () => ({ connectDB: jest.fn() }));
jest.mock('./models', () => ({ Ingredient: { find: jest.fn() }, User: {} }));

type Row = { _id: string; name: string; normalizedName: string };

function mockIngredients(rows: Row[]) {
  jest.mocked(Ingredient.find).mockImplementation(((filter: { name: { $regex: string; $options: string } }) => {
    const regex = new RegExp(filter.name.$regex, filter.name.$options);
    const matches = rows.filter((row) => regex.test(row.name))
      .sort((a, b) => a.normalizedName < b.normalizedName ? -1 : a.normalizedName > b.normalizedName ? 1 : a._id.localeCompare(b._id));
    return {
      select: () => ({
        sort: () => ({
          limit: (limit: number) => ({ lean: async () => matches.slice(0, limit) }),
        }),
      }),
    };
  }) as never);
}

function request(query = '') {
  return new Request(`http://localhost/api/ingredients${query}`);
}

describe('ingredient suggestions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('does not access the database for fewer than two trimmed characters', async () => {
    for (const query of ['', '?q=+', '?q=a', '?q=%F0%9F%8D%8B']) {
      const response = await GET(request(query));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual([]);
    }
    expect(connectDB).not.toHaveBeenCalled();
  });

  it('returns sorted substring matches with stable ids and Serbian accent equivalence', async () => {
    mockIngredients([
      { _id: '2', name: 'Crni luk', normalizedName: 'crni luk' },
      { _id: '1', name: 'Čili', normalizedName: 'čili' },
      { _id: '3', name: 'crvena paprika', normalizedName: 'crvena paprika' },
      { _id: '4', name: 'Đumbir', normalizedName: 'đumbir' },
      { _id: '5', name: 'Djem', normalizedName: 'djem' },
      { _id: '6', name: 'Šećer', normalizedName: 'šećer' },
      { _id: '7', name: 'Žito', normalizedName: 'žito' },
    ]);
    let response = await GET(request('?q=c'));
    expect(await response.json()).toEqual([]);
    response = await GET(request('?q=Cr'));
    expect(await response.json()).toEqual([{ id: '2', name: 'Crni luk' }, { id: '3', name: 'crvena paprika' }]);
    response = await GET(request('?q=ci'));
    expect(await response.json()).toEqual([{ id: '1', name: 'Čili' }]);
    response = await GET(request('?q=dj'));
    expect(await response.json()).toEqual([{ id: '5', name: 'Djem' }, { id: '4', name: 'Đumbir' }]);
    response = await GET(request('?q=%C4%91u'));
    expect(await response.json()).toEqual([{ id: '4', name: 'Đumbir' }]);
    response = await GET(request('?q=luk'));
    expect(await response.json()).toEqual([{ id: '2', name: 'Crni luk' }]);
    response = await GET(request('?q=sec'));
    expect(await response.json()).toEqual([{ id: '6', name: 'Šećer' }]);
    response = await GET(request('?q=%C5%A1e%C4%87'));
    expect(await response.json()).toEqual([{ id: '6', name: 'Šećer' }]);
    response = await GET(request('?q=zi'));
    expect(await response.json()).toEqual([{ id: '7', name: 'Žito' }]);
  });

  it('escapes regex input and handles empty results', async () => {
    mockIngredients([
      { _id: '1', name: 'a.* flour', normalizedName: 'a.* flour' },
      { _id: '2', name: 'apple flour', normalizedName: 'apple flour' },
    ]);
    let response = await GET(request('?q=a.*'));
    expect(await response.json()).toEqual([{ id: '1', name: 'a.* flour' }]);
    response = await GET(request('?q=nonexistent'));
    expect(await response.json()).toEqual([]);
    mockIngredients([]);
    response = await GET(request('?q=flour'));
    expect(await response.json()).toEqual([]);
  });

  it('applies default, maximum and minimum limits and rejects malformed parameters', async () => {
    mockIngredients(Array.from({ length: 25 }, (_, i) => ({
      _id: String(i), name: `Flour ${String(i).padStart(2, '0')}`, normalizedName: `flour ${String(i).padStart(2, '0')}`,
    })));
    for (const [query, expected] of [['?q=fl', 10], ['?q=fl&limit=100', 20], ['?q=fl&limit=0', 1], ['?q=fl&limit=3', 3]] as const) {
      expect(await (await GET(request(query))).json()).toHaveLength(expected);
    }
    for (const query of ['?q=fl&limit=-1', '?q=fl&limit=1.5', '?q=fl&limit=', `?q=${'a'.repeat(101)}`, '?q=ab%00']) {
      expect((await GET(request(query))).status).toBe(400);
    }
  });

  it('returns the standard server error on database failure', async () => {
    jest.mocked(connectDB).mockRejectedValueOnce(new Error('database unavailable'));
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const response = await GET(request('?q=fl'));
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ statusCode: 500, message: 'Internal server error' });
      jest.mocked(Ingredient.find).mockImplementationOnce(() => { throw new Error('query failed'); });
      const queryResponse = await GET(request('?q=fl'));
      expect(queryResponse.status).toBe(500);
      expect(await queryResponse.json()).toEqual({ statusCode: 500, message: 'Internal server error' });
    } finally {
      log.mockRestore();
    }
  });
});
