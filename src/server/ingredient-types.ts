import { Types } from 'mongoose';
import { connectDB } from './db';
import { HttpError, pageParam } from './http';
import { isDuplicateKey, normalize } from './ingredient-review';
import { AuditLog, Ingredient, IngredientType, User } from './models';
import { buildAccentInsensitivePattern } from './search-normalization';

const MAX_NAME_LENGTH = 80;
const MAX_QUERY_LENGTH = 100;

type TypeRow = { _id: unknown; name: string };
type IngredientRow = { _id: unknown; name: string; variant?: string | null; typeId?: unknown };

export const typeOutput = (type: TypeRow) => ({ id: String(type._id), name: type.name });

export function objectId(value: unknown) {
  if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) throw new HttpError(400, 'Neispravan ID');
  return new Types.ObjectId(value);
}

export function field(body: unknown, key: string): unknown {
  return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>)[key] : undefined;
}

function checkedName(body: unknown) {
  const value = field(body, 'name');
  const name = typeof value === 'string' ? value.trim().normalize('NFC') : '';
  if (!name) throw new HttpError(400, 'Naziv tipa sastojka je obavezan');
  if (name.length > MAX_NAME_LENGTH) throw new HttpError(400, `Naziv tipa sastojka može imati najviše ${MAX_NAME_LENGTH} karaktera`);
  if (/[\u0000-\u001f\u007f]/.test(name)) throw new HttpError(400, 'Naziv tipa sastojka nije ispravan');
  return name;
}

const duplicateName = () => new HttpError(409, 'Tip sastojka sa ovim nazivom već postoji');
export const missingType = () => new HttpError(404, 'Tip sastojka nije pronađen');
export const missingIngredient = () => new HttpError(404, 'Sastojak nije pronađen');

async function saveUnique<T>(name: string, except: Types.ObjectId | null, save: () => Promise<T>) {
  const filter: Record<string, unknown> = { normalizedName: { $regex: `^${buildAccentInsensitivePattern(name)}$` } };
  if (except) filter._id = { $ne: except };
  if (await IngredientType.exists(filter)) throw duplicateName();
  try {
    return await save();
  } catch (error) {
    if (isDuplicateKey(error)) throw duplicateName();
    throw error;
  }
}

export async function audit(adminId: string, action: string, target: { _id: unknown; name: string }) {
  try {
    const admin = await User.findById(adminId).select('username').lean();
    await AuditLog.create({
      adminId, adminUsername: admin?.username ?? '', action,
      targetId: String(target._id), targetName: target.name,
    });
  } catch (error) {
    console.error(`Failed to write ${action} audit entry:`, error);
  }
}

export async function listIngredientTypes() {
  await connectDB();
  const [types, counts] = await Promise.all([
    IngredientType.find().lean(),
    Ingredient.aggregate<{ _id: unknown; count: number }>([{ $group: { _id: '$typeId', count: { $sum: 1 } } }]),
  ]);
  const countById = new Map(counts.map((entry) => [String(entry._id), entry.count]));
  const items = types
    .map((type) => ({ ...typeOutput(type), ingredientCount: countById.get(String(type._id)) ?? 0 }))
    .sort((a, b) => a.name.localeCompare(b.name, 'sr-Latn'));
  const total = counts.reduce((sum, entry) => sum + entry.count, 0);
  return { items, untypedCount: total - items.reduce((sum, type) => sum + type.ingredientCount, 0) };
}

export async function createIngredientType(body: unknown, adminId: string) {
  const name = checkedName(body);
  await connectDB();
  const type = await saveUnique(name, null, () => IngredientType.create({ name, normalizedName: normalize(name) }));
  await audit(adminId, 'create_ingredient_type', type);
  return typeOutput(type);
}

export async function updateIngredientType(id: unknown, body: unknown, adminId: string) {
  const typeId = objectId(id);
  const name = checkedName(body);
  await connectDB();
  const type = await saveUnique(name, typeId, () => IngredientType.findByIdAndUpdate(
    typeId, { $set: { name, normalizedName: normalize(name) } }, { returnDocument: 'after' },
  ).lean().exec());
  if (!type) throw missingType();
  await audit(adminId, 'update_ingredient_type', type);
  return typeOutput(type);
}

export async function deleteIngredientType(id: unknown, adminId: string) {
  const typeId = objectId(id);
  await connectDB();
  const type = await IngredientType.findByIdAndDelete(typeId).lean();
  if (!type) throw missingType();
  await Ingredient.updateMany({ typeId }, { $set: { typeId: null } });
  await audit(adminId, 'delete_ingredient_type', type);
}

export async function findCatalogIngredients(params: URLSearchParams) {
  const query = (params.get('query') ?? '').trim().normalize('NFC');
  if (query.length > MAX_QUERY_LENGTH) throw new HttpError(400, 'Neispravan upit');
  const type = params.get('type') ?? '';
  const typeId = type && type !== 'none' ? objectId(type) : null;
  const limit = pageParam(params, 'limit', 20, 50);
  const requestedPage = pageParam(params, 'page', 1);
  await connectDB();
  const types = await IngredientType.find().select('name').lean();
  const knownTypeIds = types.map((row) => row._id);

  const clauses: Record<string, unknown>[] = [];
  if (typeId) clauses.push({ typeId });
  // Also matches ingredients whose type no longer exists.
  if (type === 'none') clauses.push({ typeId: { $nin: knownTypeIds } });
  if (query) {
    const pattern = new RegExp(buildAccentInsensitivePattern(query), 'i');
    clauses.push({ $or: ['name', 'normalizedName', 'otherNames'].map((key) => ({ [key]: pattern })) });
  }
  const filter = clauses.length ? { $and: clauses } : {};
  const total = await Ingredient.countDocuments(filter);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(requestedPage, totalPages);
  const rows = await Ingredient.find(filter).select('name variant typeId otherNames')
    .collation({ locale: 'sr_Latn' }).sort({ normalizedName: 1, _id: 1 })
    .skip((page - 1) * limit).limit(limit).lean();
  const known = new Set(knownTypeIds.map(String));
  const ingredients = rows.map((row) => ({ ...row, typeId: known.has(String(row.typeId)) ? row.typeId : null }));
  return { ingredients, types, paging: { total, page, limit, totalPages } };
}

export async function listCatalogIngredients(params: URLSearchParams) {
  const { ingredients, paging } = await findCatalogIngredients(params);
  return { items: ingredients.map(ingredientOutput), ...paging };
}

function ingredientOutput(row: IngredientRow) {
  return {
    id: String(row._id),
    name: [row.name, row.variant].filter(Boolean).join(' '),
    typeId: row.typeId ? String(row.typeId) : null,
  };
}

export async function assignIngredientType(id: unknown, body: unknown) {
  const ingredientId = objectId(id);
  const value = field(body, 'typeId');
  const typeId = value === null ? null : objectId(value);
  await connectDB();
  if (typeId && !await IngredientType.exists({ _id: typeId })) throw missingType();
  const ingredient = await Ingredient.findByIdAndUpdate(ingredientId, { $set: { typeId } }, { returnDocument: 'after' }).lean();
  if (!ingredient) throw missingIngredient();
  return ingredientOutput(ingredient);
}
