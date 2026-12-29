import { Ingredient } from './models';
import { buildAccentInsensitivePattern } from './search-normalization';

// Catalog names are shorter than this; longer recipe text would only build oversized patterns.
const MAX_LENGTH = 256;

/** Finds the ingredient that has any of these as its full name or as an alternative name. */
export async function findIngredientByName(names: string[]) {
  const exact = names.filter((name) => name.length <= MAX_LENGTH)
    .map((name) => new RegExp(`^${buildAccentInsensitivePattern(name).replace(/\s+/g, '\\s+')}$`, 'i'));
  return await Ingredient.findOne({ $or: [{ normalizedName: { $in: exact } }, { otherNames: { $in: exact } }] }).lean();
}
