import { Types } from 'mongoose';
import { connectDB } from './db';
import { HttpError } from './http';
import { isDuplicateKey, normalize } from './ingredient-review';
import {
  audit, field, findCatalogIngredients, missingIngredient, missingType, objectId, typeOutput,
} from './ingredient-types';
import { Ingredient, IngredientType } from './models';
import { normalizeSearchText } from './search-normalization';

const MAX_LENGTH = 120;

type IngredientRow = { _id: unknown; name: string; variant?: string | null; typeId?: unknown; otherNames?: string[] | null };
type NamedIngredient = Pick<IngredientRow, 'name' | 'variant' | 'otherNames'>;

const fullName = ({ name, variant }: NamedIngredient) => [name, variant].filter(Boolean).join(' ');
const allNames = (ingredient: NamedIngredient) => [fullName(ingredient), ...(ingredient.otherNames ?? [])];

function detailsOutput(row: IngredientRow) {
  return {
    id: String(row._id), name: row.name, variant: row.variant || null,
    typeId: row.typeId ? String(row.typeId) : null, otherNames: [...(row.otherNames ?? [])],
  };
}

function checkedText(value: unknown, label: string) {
  if (value === undefined || value === null) return '';
  const text = typeof value === 'string' ? value.normalize('NFC').replace(/\s+/g, ' ').trim() : null;
  if (text === null || /[\u0000-\u001f\u007f]/.test(text)) throw new HttpError(400, 'Neispravan zahtev');
  if (text.length > MAX_LENGTH) throw new HttpError(400, `${label} može imati najviše ${MAX_LENGTH} karaktera`);
  return text;
}

function checkedIngredient(body: unknown) {
  const name = checkedText(field(body, 'name'), 'Naziv');
  if (!name) throw new HttpError(400, 'Naziv sastojka je obavezan');
  const variant = checkedText(field(body, 'variant'), 'Varijanta') || null;
  const typeId = field(body, 'typeId') ? objectId(field(body, 'typeId')) : null;
  const rawNames = field(body, 'otherNames') ?? [];
  if (!Array.isArray(rawNames)) throw new HttpError(400, 'Neispravan zahtev');

  const normalizedName = normalize(fullName({ name, variant }));
  const otherNames = new Map<string, string>();
  for (const value of rawNames) {
    const otherName = checkedText(value, 'Alternativni naziv');
    const key = normalize(otherName);
    // Spellings without diacritics are kept, since they are useful alternative names.
    if (otherName && key !== normalizedName && !otherNames.has(key)) otherNames.set(key, otherName);
  }
  return { name, variant, typeId, normalizedName, otherNames: [...otherNames.values()] };
}

async function save<T>(values: ReturnType<typeof checkedIngredient>, except: Types.ObjectId | null, write: () => Promise<T>) {
  if (values.typeId && !await IngredientType.exists({ _id: values.typeId })) throw missingType();

  // Search ignores alternative names that lead to several ingredients, so each name has one owner.
  const others = await Ingredient.find(except ? { _id: { $ne: except } } : {}).select('name variant otherNames').lean();
  const owners = new Map(others.flatMap((other) =>
    allNames(other).map((name) => [normalizeSearchText(name), fullName(other)] as const)));
  for (const name of allNames(values)) {
    const owner = owners.get(normalizeSearchText(name));
    if (owner) throw new HttpError(409, `Naziv "${name}" već pripada sastojku "${owner}"`);
  }

  try {
    return await write();
  } catch (error) {
    if (isDuplicateKey(error)) throw new HttpError(409, `Sastojak "${fullName(values)}" već postoji`);
    throw error;
  }
}

export async function listIngredients(params: URLSearchParams) {
  const { ingredients, types, paging } = await findCatalogIngredients(params);
  return {
    items: ingredients.map(detailsOutput),
    types: types.map(typeOutput).sort((a, b) => a.name.localeCompare(b.name, 'sr-Latn')),
    ...paging,
  };
}

export async function createIngredient(body: unknown, adminId: string) {
  const values = checkedIngredient(body);
  await connectDB();
  const ingredient = await save(values, null, () => Ingredient.create(values));
  await audit(adminId, 'create_ingredient', { _id: ingredient._id, name: fullName(values) });
  return detailsOutput(ingredient);
}

export async function updateIngredient(id: unknown, body: unknown, adminId: string) {
  const ingredientId = objectId(id);
  const values = checkedIngredient(body);
  await connectDB();
  const ingredient = await save(values, ingredientId, () => Ingredient.findByIdAndUpdate(
    ingredientId, { $set: values }, { returnDocument: 'after' },
  ).lean().exec());
  if (!ingredient) throw missingIngredient();
  await audit(adminId, 'update_ingredient', { _id: ingredientId, name: fullName(values) });
  return detailsOutput(ingredient);
}

export async function deleteIngredient(id: unknown, adminId: string) {
  const ingredientId = objectId(id);
  await connectDB();
  const ingredient = await Ingredient.findByIdAndDelete(ingredientId).lean();
  if (!ingredient) throw missingIngredient();
  await audit(adminId, 'delete_ingredient', { _id: ingredientId, name: fullName(ingredient) });
}
