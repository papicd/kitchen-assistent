/** @jest-environment node */

import { DELETE, PATCH } from '../app/api/admin/ingredient-types/[id]/route';
import { GET, POST } from '../app/api/admin/ingredient-types/route';
import { PATCH as ASSIGN } from '../app/api/admin/ingredients/[id]/route';
import { GET as LIST } from '../app/api/admin/ingredients/route';
import { getAuth } from './http';
import { AuditLog, Ingredient, IngredientType, User } from './models';

jest.mock('./db', () => ({ connectDB: jest.fn() }));
jest.mock('./http', () => ({ ...jest.requireActual('./http'), getAuth: jest.fn() }));
jest.mock('./models', () => ({
  AuditLog: { create: jest.fn() },
  Ingredient: { aggregate: jest.fn(), countDocuments: jest.fn(), find: jest.fn(), findByIdAndUpdate: jest.fn(), updateMany: jest.fn() },
  IngredientType: { create: jest.fn(), exists: jest.fn(), find: jest.fn(), findByIdAndDelete: jest.fn(), findByIdAndUpdate: jest.fn() },
  User: { findById: jest.fn() },
}));

const typeId = '507f1f77bcf86cd799439011';
const deletedTypeId = '507f1f77bcf86cd799439012';
const ingredientId = '507f1f77bcf86cd799439013';
const adminId = '507f1f77bcf86cd799439014';
const lean = (value: unknown) => ({ lean: () => Promise.resolve(value) });
const context = (id: string) => ({ params: Promise.resolve({ id }) });
const request = (method = 'GET', body?: unknown, query = '') => new Request(`http://localhost/api/admin${query}`, {
  method, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
});

function mockTypes(rows: { _id: string; name: string }[]) {
  jest.mocked(IngredientType.find).mockReturnValue({ ...lean(rows), select: () => lean(rows) } as never);
}

function mockIngredients(rows: object[], total = rows.length) {
  const query: Record<string, jest.Mock> = { lean: jest.fn().mockResolvedValue(rows) };
  for (const method of ['select', 'collation', 'sort', 'skip', 'limit']) query[method] = jest.fn(() => query);
  jest.mocked(Ingredient.countDocuments).mockResolvedValue(total as never);
  jest.mocked(Ingredient.find).mockReturnValue(query as never);
  return query;
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(getAuth).mockResolvedValue({ id: adminId, isAdmin: true, isSuperAdmin: false });
  jest.mocked(User.findById).mockReturnValue({ select: () => lean({ username: 'admin' }) } as never);
  jest.mocked(IngredientType.exists).mockResolvedValue(null);
});

it('restricts every endpoint to administrators', async () => {
  jest.mocked(getAuth).mockResolvedValue({ id: adminId, isAdmin: false, isSuperAdmin: false });
  const responses = await Promise.all([
    GET(request()), POST(request('POST', { name: 'Voće' })),
    PATCH(request('PATCH', { name: 'Voće' }), context(typeId)), DELETE(request('DELETE'), context(typeId)),
    LIST(request()), ASSIGN(request('PATCH', { typeId }), context(ingredientId)),
  ]);
  expect(responses.map((response) => response.status)).toEqual([403, 403, 403, 403, 403, 403]);
  expect(IngredientType.create).not.toHaveBeenCalled();
  expect(IngredientType.findByIdAndDelete).not.toHaveBeenCalled();
  expect(Ingredient.findByIdAndUpdate).not.toHaveBeenCalled();
});

it('lists types in Serbian order with usage and counts unknown types as untyped', async () => {
  mockTypes([{ _id: 'z', name: 'Žitarice' }, { _id: 'c', name: 'Čajevi' }, { _id: 'v', name: 'Voće' }]);
  jest.mocked(Ingredient.aggregate).mockResolvedValue([
    { _id: 'v', count: 3 }, { _id: null, count: 4 }, { _id: deletedTypeId, count: 1 },
  ] as never);
  await expect((await GET(request())).json()).resolves.toEqual({
    items: [
      { id: 'c', name: 'Čajevi', ingredientCount: 0 },
      { id: 'v', name: 'Voće', ingredientCount: 3 },
      { id: 'z', name: 'Žitarice', ingredientCount: 0 },
    ],
    untypedCount: 5,
  });
});

it('creates a normalized type and writes an audit entry', async () => {
  jest.mocked(IngredientType.create).mockResolvedValue({ _id: typeId, name: 'Začini' } as never);
  const response = await POST(request('POST', { name: '  Zac\u030cini ' }));
  expect(response.status).toBe(201);
  await expect(response.json()).resolves.toEqual({ id: typeId, name: 'Začini' });
  expect(IngredientType.create).toHaveBeenCalledWith({ name: 'Začini', normalizedName: 'začini' });
  expect(AuditLog.create).toHaveBeenCalledWith({
    adminId, adminUsername: 'admin', action: 'create_ingredient_type', targetId: typeId, targetName: 'Začini',
  });
});

it('rejects invalid and duplicate names, including concurrent duplicates', async () => {
  for (const body of ['bad json', {}, [], { name: ' ' }, { name: 5 }, { name: 'a'.repeat(81) }, { name: 'a\u0000b' }]) {
    expect((await POST(request('POST', body))).status).toBe(400);
  }
  jest.mocked(IngredientType.exists).mockResolvedValueOnce({ _id: typeId } as never);
  expect((await POST(request('POST', { name: 'Voce' }))).status).toBe(409);
  const [duplicate] = jest.mocked(IngredientType.exists).mock.calls[0] as unknown as [{ normalizedName: { $regex: string } }];
  const pattern = duplicate.normalizedName.$regex;
  expect(new RegExp(pattern).test('voće')).toBe(true);
  expect(new RegExp(pattern).test('voće i povrće')).toBe(false);
  expect(IngredientType.create).not.toHaveBeenCalled();
  jest.mocked(IngredientType.create).mockRejectedValueOnce(Object.assign(new Error('duplicate key'), { code: 11000 }));
  expect((await POST(request('POST', { name: 'Voće' }))).status).toBe(409);
});

it('renames a type without conflicting with itself', async () => {
  const update = (value: unknown) => ({ lean: () => ({ exec: () => Promise.resolve(value) }) });
  jest.mocked(IngredientType.findByIdAndUpdate).mockReturnValueOnce(update({ _id: typeId, name: 'Sveže voće' }) as never)
    .mockReturnValueOnce(update(null) as never);
  const response = await PATCH(request('PATCH', { name: 'Sveže voće' }), context(typeId));
  await expect(response.json()).resolves.toEqual({ id: typeId, name: 'Sveže voće' });
  const [filter] = jest.mocked(IngredientType.exists).mock.calls[0] as unknown as [{ _id: { $ne: unknown } }];
  expect(String(filter._id.$ne)).toBe(typeId);
  expect(jest.mocked(IngredientType.findByIdAndUpdate).mock.calls[0][1]).toEqual({ $set: { name: 'Sveže voće', normalizedName: 'sveže voće' } });
  expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'update_ingredient_type' }));
  expect((await PATCH(request('PATCH', { name: 'Voće' }), context(typeId))).status).toBe(404);
  expect((await PATCH(request('PATCH', { name: 'Voće' }), context('bad'))).status).toBe(400);
});

it('deletes a type and leaves its ingredients without a type', async () => {
  jest.mocked(IngredientType.findByIdAndDelete).mockReturnValueOnce(lean({ _id: typeId, name: 'Voće' }) as never)
    .mockReturnValueOnce(lean(null) as never);
  expect((await DELETE(request('DELETE'), context(typeId))).status).toBe(200);
  expect(Ingredient.updateMany).toHaveBeenCalledTimes(1);
  const [filter, update] = jest.mocked(Ingredient.updateMany).mock.calls[0] as unknown as [{ typeId: unknown }, unknown];
  expect(String(filter.typeId)).toBe(typeId);
  expect(update).toEqual({ $set: { typeId: null } });
  expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'delete_ingredient_type', targetName: 'Voće' }));
  expect((await DELETE(request('DELETE'), context(typeId))).status).toBe(404);
  expect(Ingredient.updateMany).toHaveBeenCalledTimes(1);
});

it('keeps a saved type when the audit entry fails', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.mocked(IngredientType.create).mockResolvedValue({ _id: typeId, name: 'Voće' } as never);
  jest.mocked(AuditLog.create).mockRejectedValue(new Error('audit unavailable') as never);
  expect((await POST(request('POST', { name: 'Voće' }))).status).toBe(201);
  expect(log).toHaveBeenCalled();
  log.mockRestore();
});

it('searches the catalog, clamps the page and hides types that no longer exist', async () => {
  mockTypes([{ _id: typeId, name: 'Povrće' }]);
  const query = mockIngredients([
    { _id: '1', name: 'Paprika', variant: 'crvena', typeId },
    { _id: '2', name: 'Paradajz', typeId: deletedTypeId },
    { _id: '3', name: 'Patlidžan', variant: null, typeId: null },
  ], 23);
  const response = await LIST(request('GET', undefined, '?query=patlidzan&page=9&limit=10'));
  await expect(response.json()).resolves.toEqual({
    items: [
      { id: '1', name: 'Paprika crvena', typeId }, { id: '2', name: 'Paradajz', typeId: null }, { id: '3', name: 'Patlidžan', typeId: null },
    ],
    total: 23, page: 3, limit: 10, totalPages: 3,
  });
  expect(query.skip).toHaveBeenCalledWith(20);
  const [{ $and: [{ $or: fields }] }] = jest.mocked(Ingredient.find).mock.calls[0] as unknown as [{ $and: { $or: Record<string, RegExp>[] }[] }];
  expect(fields.map((entry) => Object.keys(entry)[0])).toEqual(['name', 'normalizedName', 'otherNames']);
  expect(fields[0].name.test('Plavi patlidžan')).toBe(true);
});

it('filters by one type, by no type and validates parameters', async () => {
  mockTypes([{ _id: typeId, name: 'Povrće' }]);
  mockIngredients([]);
  await LIST(request('GET', undefined, `?type=${typeId}`));
  await LIST(request('GET', undefined, '?type=none'));
  await LIST(request());
  const filters = jest.mocked(Ingredient.find).mock.calls.map(([filter]) => filter as unknown as { $and?: { typeId: unknown }[] });
  expect(String(filters[0].$and?.[0].typeId)).toBe(typeId);
  expect(filters[1].$and).toEqual([{ typeId: { $nin: [typeId] } }]);
  expect(filters[2]).toEqual({});
  for (const query of ['?type=bad', '?page=0', '?limit=x', `?query=${'a'.repeat(101)}`]) {
    expect((await LIST(request('GET', undefined, query))).status).toBe(400);
  }
});

it('assigns and clears the type of an ingredient', async () => {
  jest.mocked(IngredientType.exists).mockResolvedValueOnce({ _id: typeId } as never);
  jest.mocked(Ingredient.findByIdAndUpdate).mockReturnValueOnce(lean({ _id: ingredientId, name: 'Paprika', typeId }) as never)
    .mockReturnValueOnce(lean({ _id: ingredientId, name: 'Paprika', typeId: null }) as never)
    .mockReturnValueOnce(lean(null) as never);
  await expect((await ASSIGN(request('PATCH', { typeId }), context(ingredientId))).json()).resolves.toEqual({ id: ingredientId, name: 'Paprika', typeId });
  await expect((await ASSIGN(request('PATCH', { typeId: null }), context(ingredientId))).json()).resolves.toEqual({ id: ingredientId, name: 'Paprika', typeId: null });
  expect(jest.mocked(Ingredient.findByIdAndUpdate).mock.calls[1][1]).toEqual({ $set: { typeId: null } });
  expect((await ASSIGN(request('PATCH', { typeId: null }), context(ingredientId))).status).toBe(404);
});

it('does not assign unknown or malformed types', async () => {
  expect((await ASSIGN(request('PATCH', { typeId }), context(ingredientId))).status).toBe(404);
  for (const body of ['bad', {}, { typeId: '' }, { typeId: 'bad' }]) {
    expect((await ASSIGN(request('PATCH', body), context(ingredientId))).status).toBe(400);
  }
  expect((await ASSIGN(request('PATCH', { typeId: null }), context('bad'))).status).toBe(400);
  expect(Ingredient.findByIdAndUpdate).not.toHaveBeenCalled();
});
