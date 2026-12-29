import { Ingredient, MeasurementUnit } from './models';
import { findIngredientByName } from './ingredient-names';
import { reportUnknownIngredients } from './ingredient-review';
import { knownIngredientOtherNames, recognizeIngredient, type RecognizedUnit } from './ingredient-recognition';
import { ingredientFragment } from '../lib/ingredient-autocomplete';

function normalizedName(value: string) {
  return value.trim().normalize('NFC').toLocaleLowerCase('sr');
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

export async function upsertCatalogIngredient(ingredient: { name: string; variant: string | null }) {
  const cleanName = ingredient.name.trim().normalize('NFC');
  const cleanVariant = ingredient.variant?.trim().normalize('NFC') || null;
  const key = normalizedName([cleanName, cleanVariant].filter(Boolean).join(' '));
  const otherNames = cleanVariant ? [] : knownIngredientOtherNames(cleanName);
  // Admins can rename ingredients, so one that has any of these names is the same ingredient.
  if (await findIngredientByName([key, ...otherNames])) return;
  try {
    const ingredient = await Ingredient.findOneAndUpdate({ normalizedName: key }, {
      $setOnInsert: { name: cleanName, normalizedName: key, variant: cleanVariant, otherNames },
    }, { upsert: true, returnDocument: 'after' }).lean();
    if (!ingredient) throw new Error('Ingredient could not be found after upsert');
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    const ingredient = await Ingredient.findOne({ normalizedName: key }).lean();
    if (!ingredient) throw error;
  }
}

async function upsertCatalogUnit(unit: RecognizedUnit) {
  const name = unit.name.trim().normalize('NFC');
  const symbol = unit.symbol.trim().normalize('NFC');
  const key = normalizedName(name);
  try {
    const measurementUnit = await MeasurementUnit.findOneAndUpdate({ normalizedName: key }, {
      $setOnInsert: { name, normalizedName: key, symbol },
    }, { upsert: true, returnDocument: 'after' }).lean();
    if (!measurementUnit) throw new Error('Measurement unit could not be found after upsert');
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    const measurementUnit = await MeasurementUnit.findOne({ normalizedName: key }).lean();
    if (!measurementUnit) throw error;
  }
}

export async function processRecipeIngredients(input: {
  recipeId: string;
  recipeTitle: string;
  actorUserId: string;
  ingredients: string[];
}): Promise<void> {
  const catalogOperations: Promise<unknown>[] = [];
  const unknownIngredients: string[] = [];

  for (const originalText of input.ingredients) {
    const result = recognizeIngredient(originalText);
    if (!result.recognized) {
      unknownIngredients.push(originalText);
      continue;
    }
    catalogOperations.push(upsertCatalogIngredient(result.ingredient));
    if (result.unit) catalogOperations.push(upsertCatalogUnit(result.unit));
  }

  const unknownCandidates = unknownIngredients.map((text) => {
    // Only exact catalog names are accepted below, so a wrong guess just leads to a review.
    const fragment = ingredientFragment(text, { guess: true });
    const name = normalizedName(fragment?.query ?? text);
    const probe = fragment && (fragment.start > 0 || fragment.end < text.length)
      ? recognizeIngredient(text.slice(0, fragment.start) + 'Brašno' + text.slice(fragment.end))
      : null;
    return { text, name, unit: probe?.recognized ? probe.unit : null };
  });
  const uniqueUnknownNames = [...new Set(unknownCandidates.map(({ name }) => name))];
  const catalogLookups = uniqueUnknownNames.map((name) => findIngredientByName([name]));
  const [catalogResults, lookupResults] = await Promise.all([
    Promise.allSettled(catalogOperations),
    Promise.allSettled(catalogLookups),
  ]);
  const failures = [
    ...catalogResults.flatMap((result) => result.status === 'rejected' ? [result.reason] : []),
    ...lookupResults.flatMap((result) => result.status === 'rejected' ? [result.reason] : []),
  ];

  const unmatchedNames = new Set(lookupResults.flatMap((result, index) =>
    result.status === 'fulfilled' && !result.value ? [uniqueUnknownNames[index]] : []));
  const foundNames = new Set(lookupResults.flatMap((result, index) =>
    result.status === 'fulfilled' && result.value ? [uniqueUnknownNames[index]] : []));
  const units = unknownCandidates.flatMap(({ name, unit }) =>
    foundNames.has(name) && unit ? [upsertCatalogUnit(unit)] : []);
  const unitResults = await Promise.allSettled(units);
  failures.push(...unitResults.flatMap((result) => result.status === 'rejected' ? [result.reason] : []));
  const ingredientsToReview = unknownCandidates
    .filter(({ name }) => unmatchedNames.has(name)).map(({ text }) => text);
  if (ingredientsToReview.length) {
    try {
      await reportUnknownIngredients({ ...input, ingredients: ingredientsToReview });
    } catch (error) {
      failures.push(error);
    }
  }

  if (failures.length) throw new AggregateError(failures, 'Recipe ingredient processing failed');
}
