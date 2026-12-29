/** @jest-environment node */

import { GET, PATCH } from '../app/api/admin/ingredient-review/route';
import { getAuth } from './http';
import { reportUnknownIngredients, resolveIngredientReview } from './ingredient-review';
import { Ingredient, IngredientReview, IngredientType, Notification, User } from './models';

jest.mock('./db', () => ({ connectDB: jest.fn() }));
jest.mock('./http', () => ({ ...jest.requireActual('./http'), getAuth: jest.fn() }));
jest.mock('./models', () => ({
  IngredientReview: { collection: { createIndex: jest.fn() }, findOneAndUpdate: jest.fn(), findOne: jest.fn(), updateOne: jest.fn(), find: jest.fn() },
  Ingredient: { collection: { createIndex: jest.fn() }, findOneAndUpdate: jest.fn(), findOne: jest.fn() },
  IngredientType: { exists: jest.fn(), find: jest.fn() },
  Notification: { updateOne: jest.fn(), exists: jest.fn() },
  User: { find: jest.fn() },
}));

const reviewId = '507f1f77bcf86cd799439011';
const recipeId = '507f1f77bcf86cd799439012';
const actorId = '507f1f77bcf86cd799439013';
const adminId = '507f1f77bcf86cd799439014';
const ingredientId = '507f1f77bcf86cd799439015';
const lean = (value: unknown) => ({ lean: jest.fn().mockResolvedValue(value) });
const reviewInput = { recipeId, recipeTitle: 'Soup', actorUserId: actorId, ingredients: ['  C\u030cILI  ', 'čili'] };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(User.find).mockReturnValue({ select: () => lean([{ _id: adminId, isAdmin: true }]) } as never);
  jest.mocked(IngredientReview.findOneAndUpdate).mockReturnValue(lean({ _id: reviewId, status: 'pending' }) as never);
  jest.mocked(Notification.updateOne).mockResolvedValue({} as never);
  jest.mocked(IngredientReview.updateOne).mockResolvedValue({} as never);
  jest.mocked(Ingredient.findOneAndUpdate).mockReturnValue(lean({ _id: ingredientId }) as never);
  jest.mocked(Ingredient.findOne).mockReturnValue(lean(null) as never);
});

it('preserves raw text, deduplicates normalized input and persistently notifies admins', async () => {
  await reportUnknownIngredients(reviewInput);
  expect(IngredientReview.findOneAndUpdate).toHaveBeenCalledTimes(1);
  expect(IngredientReview.findOneAndUpdate).toHaveBeenCalledWith(
    { recipeId, normalizedRawText: 'čili' },
    expect.objectContaining({ $setOnInsert: expect.objectContaining({ rawText: '  C\u030cILI  ', submittedBy: actorId, recipeTitle: 'Soup' }) }),
    expect.objectContaining({ upsert: true }),
  );
  expect(Notification.updateOne).toHaveBeenCalledWith(
    { userId: adminId, ingredientReviewId: reviewId },
    { $setOnInsert: expect.objectContaining({ type: 'ingredient_review', actorUserId: actorId, recipeId }) },
    { upsert: true },
  );
});

it('surfaces notification failures and skips closed reviews', async () => {
  jest.mocked(Notification.updateOne).mockRejectedValueOnce(new Error('database unavailable'));
  await expect(reportUnknownIngredients(reviewInput)).rejects.toThrow('database unavailable');
  jest.mocked(IngredientReview.findOneAndUpdate).mockReturnValueOnce(lean({ _id: reviewId, status: 'rejected' }) as never);
  await reportUnknownIngredients(reviewInput);
  expect(Notification.updateOne).toHaveBeenCalledTimes(1);
});

it('reports when there is no administrator to notify', async () => {
  jest.mocked(User.find).mockReturnValueOnce({ select: () => lean([]) } as never);
  await expect(reportUnknownIngredients(reviewInput)).rejects.toThrow('No administrator');
});

it('tolerates simultaneous reports and notification creation', async () => {
  const duplicate = Object.assign(new Error('duplicate key'), { code: 11000 });
  jest.mocked(IngredientReview.findOneAndUpdate).mockImplementationOnce(() => { throw duplicate; });
  jest.mocked(IngredientReview.findOne).mockReturnValueOnce(lean({ _id: reviewId, status: 'pending' }) as never);
  jest.mocked(Notification.updateOne).mockRejectedValueOnce(duplicate);
  jest.mocked(Notification.exists).mockResolvedValueOnce({ _id: reviewId } as never);
  await expect(reportUnknownIngredients(reviewInput)).resolves.toBeUndefined();
  expect(IngredientReview.findOne).toHaveBeenCalledWith({ recipeId, normalizedRawText: 'čili' });
});

it('does not swallow duplicate-key errors when no matching notification exists', async () => {
  const duplicate = Object.assign(new Error('duplicate key'), { code: 11000 });
  jest.mocked(Notification.updateOne).mockRejectedValueOnce(duplicate);
  jest.mocked(Notification.exists).mockResolvedValueOnce(null);
  await expect(reportUnknownIngredients(reviewInput)).rejects.toThrow('duplicate key');
});

it('approves with Serbian normalization and optional variant without overwriting existing ingredients', async () => {
  await resolveIngredientReview(reviewId, { action: 'approve', name: ' C\u030cILI ', variant: ' Svež ' }, adminId);
  expect(Ingredient.findOneAndUpdate).toHaveBeenCalledWith(
    { normalizedName: 'čili svež' },
    { $setOnInsert: expect.objectContaining({ name: 'ČILI', variant: 'Svež', normalizedName: 'čili svež' }) },
    expect.objectContaining({ upsert: true }),
  );
  expect(IngredientReview.updateOne).toHaveBeenCalledWith(expect.objectContaining({ _id: reviewId }), { $set: { ingredientId } });
});

it('reuses an ingredient created concurrently', async () => {
  jest.mocked(Ingredient.findOneAndUpdate).mockImplementationOnce(() => { throw Object.assign(new Error('duplicate key'), { code: 11000 }); });
  jest.mocked(Ingredient.findOne).mockImplementation(((filter: object) =>
    lean('normalizedName' in filter ? { _id: ingredientId } : null)) as never);
  await resolveIngredientReview(reviewId, { action: 'approve', name: 'Luk' }, adminId);
  expect(IngredientReview.updateOne).toHaveBeenCalledWith(expect.objectContaining({ _id: reviewId }), { $set: { ingredientId } });
});

it('links an approved name to the ingredient that already has it as an alternative', async () => {
  jest.mocked(Ingredient.findOne).mockReturnValueOnce(lean({ _id: ingredientId }) as never);
  await resolveIngredientReview(reviewId, { action: 'approve', name: 'Brašna' }, adminId);
  const names = { $in: [/^bra[sš]na$/i] };
  expect(Ingredient.findOne).toHaveBeenCalledWith({ $or: [{ normalizedName: names }, { otherNames: names }] });
  expect(Ingredient.findOneAndUpdate).not.toHaveBeenCalled();
  expect(IngredientReview.updateOne).toHaveBeenCalledWith(expect.objectContaining({ _id: reviewId }), { $set: { ingredientId } });
});

it('rejects without creating a catalog ingredient and validates input', async () => {
  await resolveIngredientReview(reviewId, { action: 'reject' }, adminId);
  expect(Ingredient.findOneAndUpdate).not.toHaveBeenCalled();
  await expect(resolveIngredientReview('bad-id', { action: 'reject' }, adminId)).rejects.toMatchObject({ status: 400 });
  await expect(resolveIngredientReview(reviewId, { action: 'approve', name: '  ' }, adminId)).rejects.toMatchObject({ status: 400 });
  await expect(resolveIngredientReview(reviewId, { action: 'approve', name: 'Luk', typeId: 'bad' }, adminId)).rejects.toMatchObject({ status: 400 });
});

it('rolls back a claim on failure and refuses already resolved reviews', async () => {
  jest.mocked(Ingredient.findOneAndUpdate).mockImplementationOnce(() => { throw new Error('failed'); });
  await expect(resolveIngredientReview(reviewId, { action: 'approve', name: 'Luk' }, adminId)).rejects.toThrow('failed');
  expect(IngredientReview.updateOne).toHaveBeenCalledWith(expect.objectContaining({ ingredientId: null }), { $set: { status: 'pending', reviewedBy: null } });
  jest.mocked(IngredientReview.findOneAndUpdate).mockReturnValueOnce(lean(null) as never);
  await expect(resolveIngredientReview(reviewId, { action: 'reject' }, adminId)).rejects.toMatchObject({ status: 409 });
});

it('restricts list and update to administrators', async () => {
  jest.mocked(getAuth).mockResolvedValue({ id: actorId, isAdmin: false, isSuperAdmin: false });
  expect((await GET(new Request('http://localhost/api/admin/ingredient-review'))).status).toBe(403);
  expect((await PATCH(new Request('http://localhost/api/admin/ingredient-review', { method: 'PATCH' }))).status).toBe(403);
  expect(IngredientReview.find).not.toHaveBeenCalled();
});

it('rejects malformed administrator requests and unknown type ids', async () => {
  jest.mocked(getAuth).mockResolvedValue({ id: adminId, isAdmin: true, isSuperAdmin: false });
  expect((await PATCH(new Request('http://localhost/api/admin/ingredient-review', { method: 'PATCH', body: 'bad' }))).status).toBe(400);
  jest.mocked(IngredientType.exists).mockResolvedValue(null);
  await expect(resolveIngredientReview(reviewId, { action: 'approve', name: 'Luk', typeId: ingredientId }, adminId)).rejects.toMatchObject({ status: 400 });
});
