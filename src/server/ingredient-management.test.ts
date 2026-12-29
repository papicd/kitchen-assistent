/** @jest-environment node */

import { DELETE, PUT } from '../app/api/admin/ingredients/[id]/route';
import { POST } from '../app/api/admin/ingredients/route';
import { GET } from '../app/api/ingredients/catalog/route';
import { getAuth, HttpError } from './http';
import { AuditLog, Ingredient, IngredientType, User } from './models';

jest.mock('./db', () => ({ connectDB: jest.fn() }));
jest.mock('./http', () => ({ ...jest.requireActual('./http'), getAuth: jest.fn() }));
jest.mock('./models', () => ({
  AuditLog: { create: jest.fn() },
  Ingredient: { countDocuments: jest.fn(), create: jest.fn(), find: jest.fn(), findByIdAndDelete: jest.fn(), findByIdAndUpdate: jest.fn() },
  IngredientType: { exists: jest.fn(), find: jest.fn() },
  User: { findById: jest.fn() },
}));

const typeId = '507f1f77bcf86cd799439011';
const ingredientId = '507f1f77bcf86cd799439013';
const adminId = '507f1f77bcf86cd799439014';
const lean = (value: unknown) => ({ lean: () => Promise.resolve(value) });
const saved = (value: unknown) => ({ lean: () => ({ exec: () => Promise.resolve(value) }) });
const context = (id: string) => ({ params: Promise.resolve({ id }) });
const request = (method = 'GET', body?: unknown, query = '') => new Request(`http://localhost/api/ingredients${query}`, {
  method, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
});
const message = async (response: Response) => (await response.json() as { message: string }).message;

function mockOthers(rows: object[]) {
  jest.mocked(Ingredient.find).mockReturnValue({ select: () => lean(rows) } as never);
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(getAuth).mockResolvedValue({ id: adminId, isAdmin: true, isSuperAdmin: false });
  jest.mocked(User.findById).mockReturnValue({ select: () => lean({ username: 'admin' }) } as never);
  jest.mocked(IngredientType.exists).mockResolvedValue({ _id: typeId } as never);
  jest.mocked(Ingredient.create).mockImplementation((async (values: object) => ({ _id: ingredientId, ...values })) as never);
  mockOthers([]);
});

it('shows ingredients only to logged-in users and lets only admins change them', async () => {
  jest.mocked(getAuth).mockRejectedValueOnce(new HttpError(401, 'Missing token'));
  expect((await GET(request())).status).toBe(401);
  expect(Ingredient.find).not.toHaveBeenCalled();

  jest.mocked(getAuth).mockResolvedValue({ id: adminId, isAdmin: false, isSuperAdmin: false });
  const responses = await Promise.all([
    POST(request('POST', { name: 'Brašno' })),
    PUT(request('PUT', { name: 'Brašno' }), context(ingredientId)),
    DELETE(request('DELETE'), context(ingredientId)),
  ]);
  expect(responses.map((response) => response.status)).toEqual([403, 403, 403]);
  expect(Ingredient.create).not.toHaveBeenCalled();
  expect(Ingredient.findByIdAndUpdate).not.toHaveBeenCalled();
  expect(Ingredient.findByIdAndDelete).not.toHaveBeenCalled();
});

it('lists all properties to a regular user together with the types', async () => {
  jest.mocked(getAuth).mockResolvedValue({ id: adminId, isAdmin: false, isSuperAdmin: false });
  jest.mocked(IngredientType.find).mockReturnValue({ select: () => lean([
    { _id: typeId, name: 'Žitarice' }, { _id: 'c', name: 'Čajevi' },
  ]) } as never);
  const query: Record<string, jest.Mock> = { lean: jest.fn().mockResolvedValue([
    { _id: '1', name: 'Brašno', variant: 'integralno', typeId, otherNames: ['brašna'] },
    { _id: '2', name: 'Voda', typeId: 'deleted-type' },
  ]) };
  for (const method of ['select', 'collation', 'sort', 'skip', 'limit']) query[method] = jest.fn(() => query);
  jest.mocked(Ingredient.find).mockReturnValue(query as never);
  jest.mocked(Ingredient.countDocuments).mockResolvedValue(2 as never);

  const response = await GET(request('GET', undefined, '?limit=30'));
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({
    items: [
      { id: '1', name: 'Brašno', variant: 'integralno', typeId, otherNames: ['brašna'] },
      { id: '2', name: 'Voda', variant: null, typeId: null, otherNames: [] },
    ],
    types: [{ id: 'c', name: 'Čajevi' }, { id: typeId, name: 'Žitarice' }],
    total: 2, page: 1, limit: 30, totalPages: 1,
  });
});

it('creates a cleaned ingredient with every alternative name and writes an audit entry', async () => {
  const many = Array.from({ length: 300 }, (_, i) => `naziv ${i}`);
  const response = await POST(request('POST', {
    name: '  Bras\u030cno ', variant: ' integralno ', typeId,
    otherNames: ['integralnog  brašna', 'brasno', '', '  ', 'Brasno', 'BRAŠNO INTEGRALNO', 'brašno', ...many],
  }));
  expect(response.status).toBe(201);
  const otherNames = ['integralnog brašna', 'brasno', 'brašno', ...many];
  await expect(response.json()).resolves.toEqual({
    id: ingredientId, name: 'Brašno', variant: 'integralno', typeId, otherNames,
  });
  const [values] = jest.mocked(Ingredient.create).mock.calls[0] as unknown as [{ typeId: unknown }];
  expect({ ...values, typeId: String(values.typeId) }).toEqual({
    name: 'Brašno', variant: 'integralno', normalizedName: 'brašno integralno', typeId, otherNames,
  });
  expect(AuditLog.create).toHaveBeenCalledWith({
    adminId, adminUsername: 'admin', action: 'create_ingredient', targetId: ingredientId, targetName: 'Brašno integralno',
  });
});

it('needs only a name', async () => {
  const response = await POST(request('POST', { name: 'So', variant: ' ', typeId: '' }));
  expect(response.status).toBe(201);
  await expect(response.json()).resolves.toEqual({ id: ingredientId, name: 'So', variant: null, typeId: null, otherNames: [] });
  expect(IngredientType.exists).not.toHaveBeenCalled();
});

it('rejects invalid values and types that do not exist', async () => {
  const long = 'a'.repeat(121);
  for (const body of [
    'bad json', {}, [], { name: ' ' }, { name: 5 }, { name: long }, { name: 'a\u0000b' }, { name: 'So', variant: long },
    { name: 'So', variant: 5 }, { name: 'So', typeId: 'bad' }, { name: 'So', otherNames: 'soli' }, { name: 'So', otherNames: [5] },
    { name: 'So', otherNames: ['soli', long] },
  ]) {
    expect((await POST(request('POST', body))).status).toBe(400);
  }
  expect(await message(await POST(request('POST', { name: 'So', otherNames: [long] }))))
    .toBe('Alternativni naziv može imati najviše 120 karaktera');
  jest.mocked(IngredientType.exists).mockResolvedValueOnce(null);
  expect((await POST(request('POST', { name: 'So', typeId }))).status).toBe(404);
  expect(Ingredient.create).not.toHaveBeenCalled();
});

it('does not let two ingredients share a name', async () => {
  mockOthers([
    { _id: '1', name: 'Mlijeko', variant: null, otherNames: ['mleko'] },
    { _id: '2', name: 'Đumbir', variant: 'svež' },
  ]);
  const conflict = async (body: object) => {
    const response = await POST(request('POST', body));
    return [response.status, await message(response)];
  };
  expect(await conflict({ name: 'Mleko' })).toEqual([409, 'Naziv "Mleko" već pripada sastojku "Mlijeko"']);
  expect(await conflict({ name: 'Jogurt', otherNames: ['jogurta', 'mlijeko'] }))
    .toEqual([409, 'Naziv "mlijeko" već pripada sastojku "Mlijeko"']);
  expect(await conflict({ name: 'Djumbir', variant: 'svez' })).toEqual([409, 'Naziv "Djumbir svez" već pripada sastojku "Đumbir svež"']);
  expect(Ingredient.create).not.toHaveBeenCalled();

  expect((await POST(request('POST', { name: 'Đumbir', otherNames: ['mleko od đumbira'] }))).status).toBe(201);
  jest.mocked(Ingredient.create).mockRejectedValueOnce(Object.assign(new Error('duplicate key'), { code: 11000 }));
  expect(await conflict({ name: 'Cimet', variant: 'mleveni' })).toEqual([409, 'Sastojak "Cimet mleveni" već postoji']);
});

it('updates every property without comparing the ingredient with itself', async () => {
  jest.mocked(Ingredient.findByIdAndUpdate)
    .mockReturnValueOnce(saved({ _id: ingredientId, name: 'Mleko', variant: null, typeId: null, otherNames: ['mlijeko'] }) as never)
    .mockReturnValueOnce(saved(null) as never);
  const body = { name: 'Mleko', variant: null, typeId: null, otherNames: ['mlijeko'] };
  const response = await PUT(request('PUT', body), context(ingredientId));
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({ id: ingredientId, ...body });
  const [filter] = jest.mocked(Ingredient.find).mock.calls[0] as unknown as [{ _id: { $ne: unknown } }];
  expect(String(filter._id.$ne)).toBe(ingredientId);
  expect(jest.mocked(Ingredient.findByIdAndUpdate).mock.calls[0][1]).toEqual({ $set: { ...body, normalizedName: 'mleko' } });
  expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ action: 'update_ingredient', targetId: ingredientId, targetName: 'Mleko' }));

  expect((await PUT(request('PUT', body), context(ingredientId))).status).toBe(404);
  expect((await PUT(request('PUT', body), context('bad'))).status).toBe(400);
  expect(AuditLog.create).toHaveBeenCalledTimes(1);
});

it('deletes an ingredient and records its full name', async () => {
  jest.mocked(Ingredient.findByIdAndDelete)
    .mockReturnValueOnce(lean({ _id: ingredientId, name: 'Maslinovo ulje', variant: 'Maslinovog ulja' }) as never)
    .mockReturnValueOnce(lean(null) as never);
  const response = await DELETE(request('DELETE'), context(ingredientId));
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({ success: true });
  expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({
    action: 'delete_ingredient', targetId: ingredientId, targetName: 'Maslinovo ulje Maslinovog ulja',
  }));
  expect((await DELETE(request('DELETE'), context(ingredientId))).status).toBe(404);
  expect((await DELETE(request('DELETE'), context('bad'))).status).toBe(400);
  expect(AuditLog.create).toHaveBeenCalledTimes(1);
});
