import mongoose from 'mongoose';
import { connectDB } from './db';
import { HttpError } from './http';
import { findIngredientByName } from './ingredient-names';
import { Ingredient, IngredientReview, IngredientType, Notification, User } from './models';
import { isSuperAdmin } from './super-admin';

export const normalize = (value: string) => value.trim().normalize('NFC').toLocaleLowerCase('sr');

export function isDuplicateKey(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

export async function reportUnknownIngredients(input: {
  recipeId: string;
  recipeTitle: string;
  actorUserId: string;
  ingredients: string[];
}): Promise<void> {
  if (!input.ingredients.some((text) => text.trim())) return;
  await connectDB();
  const admins = (await User.find({ $or: [{ isAdmin: true }, { isSuperAdmin: true }] })
    .select('isAdmin isSuperAdmin email').lean())
    .filter((user) => user.isAdmin || isSuperAdmin(user));
  if (!admins.length) throw new Error('No administrator is available for ingredient review notifications');
  const seen = new Set<string>();
  for (const rawText of input.ingredients) {
    const normalizedRawText = normalize(rawText);
    if (!normalizedRawText || seen.has(normalizedRawText)) continue;
    seen.add(normalizedRawText);
    const filter = { recipeId: input.recipeId, normalizedRawText };
    let review;
    try {
      review = await IngredientReview.findOneAndUpdate(filter, {
        $setOnInsert: { ...filter, rawText, recipeTitle: input.recipeTitle, submittedBy: input.actorUserId, status: 'pending' },
      }, { upsert: true, returnDocument: 'after' }).lean();
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      review = await IngredientReview.findOne(filter).lean();
    }
    if (!review) throw new Error('Ingredient review could not be found after reporting');
    if (review.status !== 'pending') continue;
    for (const admin of admins) {
      const notificationFilter = { userId: admin._id, ingredientReviewId: review._id };
      try {
        await Notification.updateOne(notificationFilter, { $setOnInsert: {
          ...notificationFilter, type: 'ingredient_review', actorUserId: input.actorUserId,
          recipeId: input.recipeId, recipeTitle: input.recipeTitle,
        } }, { upsert: true });
      } catch (error) {
        if (!isDuplicateKey(error) || !await Notification.exists(notificationFilter)) throw error;
      }
    }
  }
}

function checkedText(value: unknown, required: boolean, max: number): string | null {
  if ((value === undefined || value === null || value === '') && !required) return null;
  if (typeof value !== 'string') throw new HttpError(400, 'Invalid ingredient value');
  const result = value.trim().normalize('NFC');
  if ((!result && required) || result.length > max || /[\u0000-\u001f\u007f]/.test(result)) {
    throw new HttpError(400, 'Invalid ingredient value');
  }
  return result || null;
}

export async function listIngredientReviews() {
  await connectDB();
  const [reviews, types] = await Promise.all([
    IngredientReview.find({ status: 'pending' }).sort({ createdAt: 1, _id: 1 }).lean(),
    IngredientType.find().sort({ normalizedName: 1 }).lean(),
  ]);
  const users = await User.find({ _id: { $in: reviews.map((review) => review.submittedBy) } }).select('username').lean();
  const names = new Map(users.map((user) => [String(user._id), user.username]));
  return {
    items: reviews.map((review) => ({
      id: String(review._id), rawText: review.rawText, recipeId: String(review.recipeId),
      recipeTitle: review.recipeTitle, submittedBy: { id: String(review.submittedBy), username: names.get(String(review.submittedBy)) ?? '' },
    })),
    types: types.map((type) => ({ id: String(type._id), name: type.name })),
  };
}

export async function resolveIngredientReview(id: unknown, body: unknown, adminId: string) {
  if (typeof id !== 'string' || !/^[a-f\d]{24}$/i.test(id)) throw new HttpError(400, 'Invalid review id');
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Invalid request');
  const data = body as Record<string, unknown>;
  if (data.action !== 'approve' && data.action !== 'reject') throw new HttpError(400, 'Invalid action');
  const name = data.action === 'approve' ? checkedText(data.name, true, 120) : null;
  const variant = data.action === 'approve' ? checkedText(data.variant, false, 120) : null;
  const typeId = data.action === 'approve' ? checkedText(data.typeId, false, 24) : null;
  if (typeId && !/^[a-f\d]{24}$/i.test(typeId)) throw new HttpError(400, 'Invalid ingredient type');
  await connectDB();
  if (typeId && !await IngredientType.exists({ _id: typeId })) throw new HttpError(400, 'Invalid ingredient type');
  const review = await IngredientReview.findOneAndUpdate(
    { _id: id, status: 'pending' },
    { $set: { status: data.action === 'approve' ? 'approved' : 'rejected', reviewedBy: adminId } },
    { returnDocument: 'after' },
  ).lean();
  if (!review) throw new HttpError(409, 'Review is unavailable');
  if (data.action === 'reject') return;

  try {
    const normalizedName = normalize([name, variant].filter(Boolean).join(' '));
    let ingredient = await findIngredientByName([normalizedName]);
    try {
      ingredient ??= await Ingredient.findOneAndUpdate({ normalizedName }, {
        $setOnInsert: { name, normalizedName, variant, typeId: typeId ? new mongoose.Types.ObjectId(typeId) : null },
      }, { upsert: true, returnDocument: 'after' }).lean();
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      ingredient = await Ingredient.findOne({ normalizedName }).lean();
    }
    if (!ingredient) throw new Error('Ingredient could not be found after approval');
    await IngredientReview.updateOne({ _id: id, status: 'approved', reviewedBy: adminId }, { $set: { ingredientId: ingredient._id } });
  } catch (error) {
    await IngredientReview.updateOne({ _id: id, status: 'approved', reviewedBy: adminId, ingredientId: null }, { $set: { status: 'pending', reviewedBy: null } });
    throw error;
  }
}
