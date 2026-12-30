import { Types } from 'mongoose';
import { AuditLog, Ingredient, Notification, Recipe, RecipeType, User } from './models';
import { HttpError } from './http';
import { buildAccentInsensitivePattern, normalizeSearchText } from './search-normalization';
import { processRecipeIngredients } from './ingredient-catalog';

type Auth = { id: string; isAdmin: boolean };
type Body = Record<string, unknown>;
type TypeItem = { _id: unknown; name: string; color: string; description?: string };
type RecipeItem = {
  _id: unknown; title: string; shortDescription: string; description: string;
  ingredients: string[]; steps: string[]; preparationTime: string; servings: string;
  typeIds: TypeItem[]; createdBy: unknown; postedByRecommendedUser: boolean;
  ratings: { userId: unknown; value: number; createdAt?: Date }[];
  comments: { _id: unknown; userId: unknown; text: string; createdAt?: Date }[];
  media?: { type: 'image' | 'video' | 'pdf'; url: string }[]; links?: unknown[]; createdAt?: Date;
};

const missingRecipe = () => new HttpError(404, 'Recept nije pronadjen');
const missingComment = () => new HttpError(404, 'Komentar nije pronadjen');
const idOf = (id: string) => {
  if (!/^[a-f\d]{24}$/i.test(id)) throw new HttpError(400, 'Neispravan ID');
  return new Types.ObjectId(id);
};
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const required = (value: unknown, message: string) => {
  const result = text(value);
  if (!result) throw new HttpError(400, message);
  return result;
};
const commentInput = (value: unknown) => {
  const result = required(value, 'Komentar ne moze biti prazan');
  if (result.length > 1000) throw new HttpError(400, 'Komentar moze imati najvise 1000 karaktera');
  return result;
};
const optional = (value: unknown) => {
  if (value !== undefined && value !== null && typeof value !== 'string') {
    throw new HttpError(400, 'Neispravan zahtev');
  }
  return text(value);
};
const list = (value: unknown, message: string) => {
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) throw new HttpError(400, message);
  const result = value.map((v: string) => v.trim()).filter(Boolean);
  if (!result.length) throw new HttpError(400, message);
  return result;
};
const terms = (value: string) => value.split(/[,\s]+/).filter(Boolean);
const typeIds = (value: string[]) => [...new Set(value.map((v) => v.trim()).filter(Boolean))]
  .filter((v) => /^[a-f\d]{24}$/i.test(v)).map((v) => new Types.ObjectId(v));
const pattern = (value: string) => new RegExp(buildAccentInsensitivePattern(value), 'i');

async function validateTypes(value: unknown) {
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
    throw new HttpError(400, 'Recept mora imati bar jedan tip');
  }
  const ids = [...new Set(value.map((v: string) => v.trim().toLowerCase()).filter(Boolean))];
  if (!ids.length) throw new HttpError(400, 'Recept mora imati bar jedan tip');
  if (ids.some((v) => !/^[a-f\d]{24}$/i.test(v))) throw new HttpError(400, 'Prosledjen je neispravan tip recepta');
  const objectIds = ids.map((v) => new Types.ObjectId(v));
  if (await RecipeType.countDocuments({ _id: { $in: objectIds } }) !== objectIds.length) {
    throw new HttpError(400, 'Jedan ili vise tipova recepta ne postoji');
  }
  return objectIds;
}

function mediaFields(body: Body) {
  const result: { media?: { type: 'image' | 'video' | 'pdf'; url: string }[]; links?: { label: string; url: string }[] } = {};
  if (body.media !== undefined) {
    if (!Array.isArray(body.media) || body.media.some((v) => !v || typeof v !== 'object' ||
      !['image', 'video', 'pdf'].includes(v.type) || typeof v.url !== 'string' || !v.url)) {
      throw new HttpError(400, 'Neispravan medijski sadrzaj');
    }
    result.media = body.media.map((v) => ({ type: v.type, url: v.url }));
  }
  if (body.links !== undefined) {
    if (!Array.isArray(body.links) || body.links.some((v) => !v || typeof v !== 'object' ||
      typeof v.label !== 'string' || !v.label || typeof v.url !== 'string' || !v.url)) {
      throw new HttpError(400, 'Neispravni linkovi');
    }
    result.links = body.links.map((v) => ({ label: v.label, url: v.url }));
  }
  return result;
}

async function recipeFields(body: Body) {
  const title = required(body.title, 'Naziv recepta je obavezan');
  const shortDescription = required(body.shortDescription, 'Kratak opis je obavezan');
  const ingredients = list(body.ingredients, 'Recept mora imati bar jedan sastojak');
  const steps = list(body.steps, 'Recept mora imati bar jedan korak pripreme');
  return { title, shortDescription, ingredients, steps, description: optional(body.description),
    preparationTime: optional(body.preparationTime), servings: optional(body.servings),
    typeIds: await validateTypes(body.typeIds), ...mediaFields(body) };
}

function typeOutput(type: TypeItem) {
  return { id: String(type._id), name: type.name, description: type.description ?? '', color: type.color };
}
function listItem(recipe: RecipeItem, userId?: string) {
  const ratings = recipe.ratings ?? [];
  const types = (recipe.typeIds ?? []).filter((t) => t && typeof t.name === 'string' && typeof t.color === 'string');
  const unique = [...new Map(types.map((t) => [String(t._id), t])).values()];
  return {
    id: String(recipe._id), title: recipe.title, shortDescription: recipe.shortDescription,
    ingredients: recipe.ingredients, preparationTime: recipe.preparationTime, servings: recipe.servings,
    averageRating: ratings.length ? Number((ratings.reduce((sum, r) => sum + r.value, 0) / ratings.length).toFixed(1)) : 0,
    ratingsCount: ratings.length, types: unique.map(typeOutput),
    postedByRecommendedUser: Boolean(recipe.postedByRecommendedUser),
    currentUserRating: ratings.find((r) => String(r.userId) === userId)?.value,
    media: (recipe.media ?? []).filter((item) => item.type === 'image' && item.url).slice(0, 1),
    author: { id: String(recipe.createdBy) },
  };
}
async function authors(ids: string[]) {
  const valid = [...new Set(ids)].filter((id) => /^[a-f\d]{24}$/i.test(id));
  const users = await User.find({ _id: { $in: valid } }).lean();
  return new Map(users.map((u) => [String(u._id), {
    id: String(u._id), firstName: u.firstName, lastName: u.lastName, username: u.username,
    email: u.email, isAdmin: u.isAdmin, isRecommended: u.isRecommended ?? false, avatarUrl: u.avatarUrl ?? null,
  }]));
}
function unknownAuthor(id: string) {
  return { id, firstName: 'Nepoznat', lastName: '', username: 'korisnik', email: '', isAdmin: false, isRecommended: false, avatarUrl: null };
}
async function attachAuthors<T extends { author: { id: string } }>(items: T[]) {
  const map = await authors(items.map((item) => item.author.id));
  return items.map((item) => ({ ...item, author: map.get(item.author.id) ?? unknownAuthor(item.author.id) }));
}
async function queryRecipes(filter: Record<string, unknown>) {
  return await Recipe.find(filter).sort({ createdAt: -1 }).populate({ path: 'typeIds', select: '_id name color' }).lean() as unknown as RecipeItem[];
}
async function details(id: string, userId?: string) {
  const recipe = await Recipe.findById(idOf(id)).populate({ path: 'typeIds', select: '_id name color' }).lean() as unknown as RecipeItem | null;
  if (!recipe) throw missingRecipe();
  const comments = (recipe.comments ?? []).map((comment) => ({
    id: String(comment._id), text: comment.text, createdAt: (comment.createdAt ?? new Date()).toISOString(),
    isRecipeOwner: String(comment.userId) === String(recipe.createdBy), author: { id: String(comment.userId) },
  }));
  const [base] = await attachAuthors([listItem(recipe, userId)]);
  const commentAuthors = await authors(comments.map((comment) => comment.author.id));
  return { ...base, description: recipe.description, steps: recipe.steps, createdBy: String(recipe.createdBy),
    currentUserRating: base.currentUserRating ?? null,
    comments: comments.map((comment) => ({ ...comment, author: commentAuthors.get(comment.author.id) ?? unknownAuthor(comment.author.id) })),
    ...(recipe.media?.length ? { media: recipe.media } : {}), ...(recipe.links?.length ? { links: recipe.links } : {}) };
}

async function notify(userIds: string[], actor: string, type: 'comment' | 'followed_author_post' | 'recipe_rated' | 'recipe_saved' | 'saved_recipe_updated', recipe: { id: string; title: string }, commentText = '', ratingValue: number | null = null) {
  const recipients = [...new Set(userIds)].filter((id) => id !== actor && /^[a-f\d]{24}$/i.test(id));
  if (recipients.length) await Notification.insertMany(recipients.map((userId) => ({
    userId: idOf(userId), actorUserId: idOf(actor), type, recipeId: idOf(recipe.id),
    recipeTitle: recipe.title.trim(), commentText, ratingValue, isRead: false, readAt: null,
  })));
}

async function processIngredientsAfterSave(input: {
  recipeId: string;
  recipeTitle: string;
  actorUserId: string;
  ingredients: string[];
}) {
  try {
    await processRecipeIngredients(input);
    return false;
  } catch (error) {
    console.error('Failed to process recipe ingredients:', error);
    return true;
  }
}

function minutes(value: string) {
  const normalized = (value ?? '').toLowerCase();
  const hours = normalized.match(/(\d+)\s*(h|hr|hour|hours|sat|sata)/i);
  const mins = normalized.match(/(\d+)\s*(m|min|minute|minutes|minut|minuta)/i);
  if (!hours && !mins) { const n = normalized.match(/\d+/); return n ? Number(n[0]) : null; }
  return Number(hours?.[1] ?? 0) * 60 + Number(mins?.[1] ?? 0);
}
function queryTypes(params: URLSearchParams) { return typeIds((params.get('typeIds') ?? '').split(',')); }
type GroceryTerm = { text: string; names: string[] };

async function resolveGroceries(groceryTerms: string[]): Promise<GroceryTerm[]> {
  // Bounds the whole query, so a single ingredient can still use a long list of alternative names.
  const nameLimit = Math.floor(2048 / Math.min(groceryTerms.length, 32));
  const resolved = await Promise.all(groceryTerms.map(async (term, index) => {
    // Bound catalog work without changing the existing behavior for excess or long terms.
    if (index >= 32 || term.length > 128) return { text: term, names: [term] };
    const identity = normalizeSearchText(term.trim());
    const exact = new RegExp(`^${buildAccentInsensitivePattern(identity)}$`, 'i');
    const rows = await Ingredient.find({ $or: [
      { normalizedName: exact },
      { name: exact, variant: { $in: [null, ''] } },
      { otherNames: exact },
    ] }).select('name variant otherNames').limit(2).lean();
    if (rows.length !== 1) return { text: term, names: [term] };
    const row = rows[0];
    const canonical = [row.name, row.variant].filter(Boolean).join(' ');
    const names = [canonical, ...(Array.isArray(row.otherNames) ? row.otherNames : [])]
      .filter((name): name is string => typeof name === 'string' && Boolean(name.trim()));
    if (!names.some((name) => normalizeSearchText(name.trim()) === identity)) return { text: term, names: [term] };
    const usable = names.filter((name) => name.length <= 128);
    return { text: term, names: [...new Set([term, ...usable])].slice(0, nameLimit) };
  }));
  return resolved;
}

function groceryScore(recipe: RecipeItem, groceryTerms: GroceryTerm[]) {
  const ingredients = (recipe.ingredients ?? []).map(normalizeSearchText);
  return groceryTerms.reduce((sum, term) => sum + (term.names.some((name) =>
    ingredients.some((v) => v.includes(normalizeSearchText(name)))) ? 1 : 0), 0);
}
const groceryAlternatives = (term: GroceryTerm) => [
  ...term.names.map((name) => ({ ingredients: pattern(name) })),
  { title: pattern(term.text) }, { description: pattern(term.text) },
];
const groceryClause = (term: GroceryTerm) => ({ $or: groceryAlternatives(term) });

async function browse(params: URLSearchParams, excludeAdmin = false) {
  const query = (params.get('query') ?? '').trim();
  const groceries = terms(params.get('groceries') ?? '');
  const resolvedGroceries = await resolveGroceries(groceries);
  const ids = queryTypes(params);
  const clauses: Record<string, unknown>[] = [];
  if (query) clauses.push({ title: pattern(query) });
  clauses.push(...resolvedGroceries.map(groceryClause));
  if (ids.length) clauses.push({ typeIds: { $in: ids } });
  const filter: Record<string, unknown> = {};
  if (clauses.length) filter.$and = clauses;
  if (params.get('recommendedOnly') === 'true') filter.postedByRecommendedUser = true;
  if (excludeAdmin) {
    const admins = await User.find({ username: 'admin' }).select('_id').lean();
    filter.createdBy = { $nin: admins.map((admin) => idOf(String(admin._id))) };
  }
  const rawRating = parseFloat(params.get('minRating') ?? '');
  const minRating = Number.isFinite(rawRating) ? Math.min(5, Number(rawRating.toFixed(1))) : 0;
  if (minRating > 0) filter.$expr = { $gte: [{ $ifNull: [{ $avg: '$ratings.value' }, 0] }, minRating] };
  const rawMax = parseInt(params.get('maxPreparationMinutes') ?? '', 10);
  const max = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : undefined;
  const rawPage = parseInt(params.get('page') ?? '', 10);
  const rawLimit = parseInt(params.get('limit') ?? '', 10);
  const page = Number.isFinite(rawPage) ? Math.max(1, rawPage) : 1;
  const limit = Number.isFinite(rawLimit) ? Math.min(24, Math.max(1, rawLimit)) : 12;
  const sort = params.get('sort') ?? 'newest';
  if (sort === 'newest' && !groceries.length && max === undefined) {
    const total = await Recipe.countDocuments(filter);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const recipes = await Recipe.find(filter).sort({ createdAt: -1 }).skip((safePage - 1) * limit).limit(limit)
      .populate({ path: 'typeIds', select: '_id name color' }).lean() as unknown as RecipeItem[];
    return { items: await attachAuthors(recipes.map((r) => listItem(r))), total, page: safePage, limit, totalPages, hasMore: safePage < totalPages };
  }
  const recipes = await queryRecipes(filter);
  const prepared = recipes.filter((r) => max === undefined || (minutes(r.preparationTime) !== null && minutes(r.preparationTime)! <= max))
    .map((r) => ({ ...listItem(r), matchedGroceries: groceries.length ? groceryScore(r, resolvedGroceries) : undefined,
      createdAtMs: r.createdAt instanceof Date ? r.createdAt.getTime() : 0, preparationMinutes: minutes(r.preparationTime) }));
  prepared.sort((a, b) => {
    if (sort === 'rating') return b.averageRating - a.averageRating || b.ratingsCount - a.ratingsCount;
    if (sort === 'quickest' && a.preparationMinutes !== b.preparationMinutes) return (a.preparationMinutes ?? Number.MAX_SAFE_INTEGER) - (b.preparationMinutes ?? Number.MAX_SAFE_INTEGER);
    return (b.matchedGroceries ?? 0) - (a.matchedGroceries ?? 0) || b.createdAtMs - a.createdAtMs;
  });
  const total = prepared.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const items = prepared.slice((safePage - 1) * limit, safePage * limit).map(({ createdAtMs, preparationMinutes, ...item }) => {
    void createdAtMs;
    void preparationMinutes;
    return item;
  });
  return { items: await attachAuthors(items), total, page: safePage, limit, totalPages, hasMore: safePage < totalPages };
}

async function search(params: URLSearchParams) {
  const ingredientParams = params.getAll('ingredient');
  const groceryTerms = ingredientParams.length
    ? [...new Set(ingredientParams.map((item) => item.trim()).filter(Boolean))]
    : terms(params.get('q') ?? '');
  const ids = queryTypes(params);
  if (!groceryTerms.length && !ids.length) return [];
  const resolvedGroceries = await resolveGroceries(groceryTerms);
  const clauses: Record<string, unknown>[] = [];
  if (groceryTerms.length) clauses.push({ $or: resolvedGroceries.flatMap(groceryAlternatives) });
  if (ids.length) clauses.push({ typeIds: { $in: ids } });
  const recipes = await queryRecipes(clauses.length > 1 ? { $and: clauses } : clauses[0]);
  return attachAuthors(recipes.map((r) => ({ ...listItem(r), matchedGroceries: groceryScore(r, resolvedGroceries) }))
    .sort((a, b) => b.matchedGroceries - a.matchedGroceries));
}

async function changeType(method: string, id: string | undefined, body: Body, auth: Auth) {
  if (!auth.isAdmin) throw new HttpError(403, 'Samo admin moze da menja tipove recepta');
  let result: { id: string; name: string; description: string; color: string } | { success: boolean };
  let targetId = id ?? '';
  let targetName = targetId;
  if (method === 'DELETE') {
    if (!id || !await RecipeType.findByIdAndDelete(idOf(id))) throw new HttpError(404, 'Tip recepta nije pronadjen');
    result = { success: true };
  } else {
    const name = required(body.name, 'Naziv tipa recepta je obavezan');
    const color = text(body.color).toUpperCase();
    if (!/^#([0-9A-F]{3}|[0-9A-F]{6})$/.test(color)) throw new HttpError(400, 'Boja mora biti HEX kod, na primer #22C55E');
    const description = optional(body.description);
    if (description.length > 500) throw new HttpError(400, 'Opis je predugacak');
    const filter: Record<string, unknown> = { name: { $regex: `^${buildAccentInsensitivePattern(name)}$`, $options: 'i' } };
    if (id) filter._id = { $ne: idOf(id) };
    if (await RecipeType.findOne(filter)) throw new HttpError(400, 'Tip recepta sa ovim nazivom vec postoji');
    const item = id ? await RecipeType.findByIdAndUpdate(idOf(id), { name, description, color }, { returnDocument: 'after' }) :
      await RecipeType.create({ name, description, color });
    if (!item) throw new HttpError(404, 'Tip recepta nije pronadjen');
    result = typeOutput(item);
    targetId = result.id;
    targetName = result.name;
  }
  try {
    const admin = await User.findById(idOf(auth.id)).select('username').lean();
    await AuditLog.create({ adminId: auth.id, adminUsername: admin?.username ?? '', action: `${method === 'POST' ? 'create' : method === 'PATCH' ? 'update' : 'delete'}_recipe_type`, targetId, targetName });
  } catch (error) {
    console.error('Failed to write recipe type audit entry:', error);
  }
  return result;
}

async function auditCommentDeletion(adminId: string, authorId: string, commentId: string, recipeTitle: string) {
  try {
    const users = await authors([adminId, authorId]);
    const { username } = users.get(authorId) ?? unknownAuthor(authorId);
    await AuditLog.create({ adminId, adminUsername: users.get(adminId)?.username ?? '', action: 'delete_comment', targetId: commentId, targetName: `@${username} · ${recipeTitle}` });
  } catch (error) {
    console.error('Failed to write comment audit entry:', error);
  }
}

async function changeComment(method: 'PATCH' | 'DELETE', recipeId: Types.ObjectId, id: string, body: Body, auth: Auth) {
  const commentId = idOf(id);
  const isEdit = method === 'PATCH';
  const newText = isEdit ? commentInput(body.text) : '';
  const recipe = await Recipe.findById(recipeId).select('title createdBy comments').lean();
  if (!recipe) throw missingRecipe();
  const comment = (recipe.comments ?? []).find((item) => String(item._id) === String(commentId));
  if (!comment) throw missingComment();
  const isAuthor = String(comment.userId) === auth.id;
  if (isEdit && !isAuthor) throw new HttpError(403, 'Nemate dozvolu za izmenu ovog komentara');
  if (!isAuthor && !auth.isAdmin) throw new HttpError(403, 'Nemate dozvolu za brisanje ovog komentara');

  const { matchedCount } = await Recipe.updateOne(
    { _id: recipeId, 'comments._id': commentId },
    isEdit ? { $set: { 'comments.$.text': newText } } : { $pull: { comments: { _id: commentId } } },
  );
  if (!matchedCount) throw missingComment();

  // The recipe author's notification holds its own copy of the comment text.
  const notification = { userId: recipe.createdBy, type: 'comment' as const, recipeId, actorUserId: comment.userId, commentText: comment.text };
  try {
    if (isEdit) await Notification.updateOne(notification, { $set: { commentText: newText } });
    else await Notification.deleteOne(notification);
  } catch (error) {
    console.error('Failed to sync comment notification:', error);
  }
  if (!isAuthor) await auditCommentDeletion(auth.id, String(comment.userId), String(commentId), recipe.title);
  return details(String(recipeId), auth.id);
}

export async function executeRecipes(method: string, path: string[], params: URLSearchParams, body: Body, auth: Auth | null) {
  const [first, second, third] = path;
  if (method === 'GET' && !first) return attachAuthors((await queryRecipes({})).map((r) => listItem(r)));
  if (method === 'GET' && first === 'browse' && path.length === 1) return browse(params);
  if (method === 'GET' && first === 'user-recipes' && path.length === 1) return browse(params, true);
  if (method === 'GET' && first === 'types' && path.length === 1) return (await RecipeType.find().sort({ name: 1 }).lean()).map(typeOutput);
  if (method === 'GET' && first === 'search' && path.length === 1) return search(params);
  if (method === 'GET' && first === 'by-user' && path.length === 2) return attachAuthors((await queryRecipes({ createdBy: idOf(second) })).map((r) => listItem(r)));
  if (method === 'GET' && path.length === 1 && /^[a-f\d]{24}$/i.test(first)) return details(first, auth?.id);
  if (!auth) throw new HttpError(401, 'Morate biti prijavljeni');
  if (first === 'types' && ((method === 'POST' && path.length === 1) || (['PATCH', 'DELETE'].includes(method) && path.length === 2))) return changeType(method, second, body, auth!);
  if (method === 'GET' && (first === 'mine' || first === 'saved' || first === 'rated') && path.length === 1) {
    let filter: Record<string, unknown> = { createdBy: idOf(auth!.id) };
    if (first === 'rated') filter = { 'ratings.userId': idOf(auth!.id) };
    if (first === 'saved') {
      const user = await User.findById(idOf(auth!.id)).select('savedRecipes').lean();
      if (!user) throw new HttpError(404, 'Korisnik nije pronadjen');
      filter = { _id: { $in: user.savedRecipes ?? [] } };
    }
    return attachAuthors((await queryRecipes(filter)).map((r) => listItem(r, first === 'mine' ? undefined : auth!.id)));
  }
  if (method === 'POST' && !first) {
    const fields = await recipeFields(body);
    const author = await User.findById(idOf(auth!.id)).lean();
    const recipe = await Recipe.create({ ...fields, createdBy: idOf(auth!.id), postedByRecommendedUser: Boolean(author?.isRecommended) });
    const ingredientProcessingFailed = await processIngredientsAfterSave({
      recipeId: String(recipe._id), recipeTitle: recipe.title, actorUserId: auth!.id, ingredients: recipe.ingredients,
    });
    const followers = await User.find({ following: idOf(auth!.id) }).select('_id').lean();
    await notify(followers.map((u) => String(u._id)), auth!.id, 'followed_author_post', { id: String(recipe._id), title: recipe.title });
    const result = await details(String(recipe._id), auth!.id);
    return ingredientProcessingFailed ? { ...result, ingredientProcessingFailed: true } : result;
  }
  if ((method === 'PATCH' || method === 'DELETE') && second === 'comments' && path.length === 3) return changeComment(method, idOf(first), third, body, auth);
  if (!first || path.length > 2) throw new HttpError(404, 'Not Found');
  const recipeId = idOf(first);
  const canonicalRecipeId = String(recipeId);
  if (method === 'PUT' && path.length === 1) {
    const recipe = await Recipe.findById(recipeId);
    if (!recipe) throw missingRecipe();
    if (!auth!.isAdmin && String(recipe.createdBy) !== auth!.id) throw new HttpError(403, 'Nemate dozvolu za izmenu ovog recepta');
    const updated = await Recipe.findByIdAndUpdate(recipeId, await recipeFields(body), { returnDocument: 'after' });
    if (!updated) throw missingRecipe();
    const ingredientProcessingFailed = await processIngredientsAfterSave({
      recipeId: String(updated._id), recipeTitle: updated.title, actorUserId: auth!.id, ingredients: updated.ingredients,
    });
    const users = await User.find({ savedRecipes: recipeId }).select('_id').lean();
    await notify(users.map((u) => String(u._id)), auth!.id, 'saved_recipe_updated', { id: first, title: updated.title });
    const result = await details(first, auth!.id);
    return ingredientProcessingFailed ? { ...result, ingredientProcessingFailed: true } : result;
  }
  if (method === 'DELETE' && path.length === 1) {
    const recipe = await Recipe.findById(recipeId);
    if (!recipe) throw missingRecipe();
    if (!auth!.isAdmin && String(recipe.createdBy) !== auth!.id) throw new HttpError(403, 'Nemate dozvolu za brisanje ovog recepta');
    await Recipe.findByIdAndDelete(recipeId);
    return { success: true };
  }
  if (method === 'POST' && path.length === 2 && ['rating', 'comments', 'save'].includes(second)) {
    const value = Number(body.value);
    if (second === 'rating' && (!Number.isInteger(value) || value < 1 || value > 5)) throw new HttpError(400, 'Ocena mora biti broj od 1 do 5');
    const comment = second === 'comments' ? commentInput(body.text) : '';
    const recipe = await Recipe.findById(recipeId);
    if (!recipe) throw missingRecipe();
    const recipient = String(recipe.createdBy);
    if (second === 'rating') {
      if (recipient === auth!.id) throw new HttpError(403, 'Ne mozete oceniti sopstveni recept');
      const existing = recipe.ratings.find((r) => String(r.userId) === auth!.id);
      if (existing) { existing.value = value; existing.createdAt = new Date(); }
      else recipe.ratings.push({ userId: idOf(auth!.id), value, createdAt: new Date() });
      await recipe.save();
      await notify([recipient], auth!.id, 'recipe_rated', { id: first, title: recipe.title }, '', value);
    } else if (second === 'comments') {
      if (!await User.exists({ _id: idOf(auth!.id) })) throw new HttpError(404, 'Korisnik nije pronadjen');
      recipe.comments.push({ userId: idOf(auth!.id), text: comment, createdAt: new Date() });
      await recipe.save();
      await notify([recipient], auth!.id, 'comment', { id: first, title: recipe.title }, comment);
    } else {
      const user = await User.findById(idOf(auth!.id));
      if (!user) throw new HttpError(404, 'Korisnik nije pronadjen');
      const saved = !(user.savedRecipes ?? []).some((id) => String(id) === canonicalRecipeId);
      if (!saved) {
        for (const collection of user.recipeCollections ?? []) collection.recipeIds = collection.recipeIds.filter((id) => String(id) !== canonicalRecipeId) as typeof collection.recipeIds;
        await user.save();
        await User.updateOne({ _id: user._id }, { $pull: { savedRecipes: recipeId } });
      } else {
        await User.updateOne({ _id: user._id }, { $addToSet: { savedRecipes: recipeId } });
        await notify([recipient], auth!.id, 'recipe_saved', { id: first, title: recipe.title });
      }
      return { saved };
    }
    return details(first, auth!.id);
  }
  throw new HttpError(404, 'Not Found');
}
