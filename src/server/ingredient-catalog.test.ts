/** @jest-environment node */

import { Ingredient, MeasurementUnit } from './models';
import { processRecipeIngredients, upsertCatalogIngredient } from './ingredient-catalog';
import { reportUnknownIngredients } from './ingredient-review';

jest.mock('./models', () => ({
  Ingredient: { findOneAndUpdate: jest.fn(), findOne: jest.fn() },
  MeasurementUnit: { findOneAndUpdate: jest.fn(), findOne: jest.fn() },
}));
jest.mock('./ingredient-review', () => ({ reportUnknownIngredients: jest.fn() }));

const lean = (value: unknown) => ({ lean: jest.fn().mockResolvedValue(value) });
const byName = (...names: RegExp[]) => ({ $or: [{ normalizedName: { $in: names } }, { otherNames: { $in: names } }] });
const input = {
  recipeId: '507f1f77bcf86cd799439012',
  recipeTitle: 'Pogača',
  actorUserId: '507f1f77bcf86cd799439013',
  ingredients: ['500 grama brašna', '  prstohvat bibera  '],
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(Ingredient.findOneAndUpdate).mockReturnValue(lean({ _id: 'ingredient-id' }) as never);
  jest.mocked(Ingredient.findOne).mockReturnValue(lean(null) as never);
  jest.mocked(MeasurementUnit.findOneAndUpdate).mockReturnValue(lean({ _id: 'unit-id' }) as never);
  jest.mocked(reportUnknownIngredients).mockResolvedValue(undefined);
});

it('upserts recognized ingredients and explicit units while reporting original unknown strings', async () => {
  await processRecipeIngredients(input);

  expect(Ingredient.findOneAndUpdate).toHaveBeenCalledWith(
    { normalizedName: 'brašno' },
    { $setOnInsert: { name: 'Brašno', normalizedName: 'brašno', variant: null, otherNames: ['brašna', 'brasno', 'brasna'] } },
    { upsert: true, returnDocument: 'after' },
  );
  expect(MeasurementUnit.findOneAndUpdate).toHaveBeenCalledWith(
    { normalizedName: 'gram' },
    { $setOnInsert: { name: 'gram', normalizedName: 'gram', symbol: 'g' } },
    { upsert: true, returnDocument: 'after' },
  );
  expect(reportUnknownIngredients).toHaveBeenCalledWith({
    ...input,
    ingredients: ['  prstohvat bibera  '],
  });
});

it('normalizes the full ingredient name and variant with Serbian NFC lowercase', async () => {
  await upsertCatalogIngredient({ name: 'C\u030cILI', variant: 'SVEŽ' });

  expect(Ingredient.findOneAndUpdate).toHaveBeenCalledWith(
    { normalizedName: 'čili svež' },
    { $setOnInsert: { name: 'ČILI', normalizedName: 'čili svež', variant: 'SVEŽ', otherNames: [] } },
    { upsert: true, returnDocument: 'after' },
  );
});

it('does not create a unit when recognition did not specify one', async () => {
  await processRecipeIngredients({ ...input, ingredients: ['Brašno'] });

  expect(Ingredient.findOneAndUpdate).toHaveBeenCalledTimes(1);
  expect(MeasurementUnit.findOneAndUpdate).not.toHaveBeenCalled();
  expect(reportUnknownIngredients).not.toHaveBeenCalled();
});

it('recognizes exact admin-approved catalog names and full variants without queuing them', async () => {
  jest.mocked(Ingredient.findOne).mockReturnValueOnce(lean({ _id: 'approved-ingredient' }) as never);
  const supplied = '  PILETINA  Batak  ';

  await processRecipeIngredients({
    ...input,
    ingredients: [supplied, 'mystery ingredient'],
  });

  expect(Ingredient.findOne).toHaveBeenCalledWith(byName(/^piletina\s+batak$/i));
  expect(reportUnknownIngredients).toHaveBeenCalledWith({
    ...input,
    ingredients: ['mystery ingredient'],
  });
});

it('matches selected catalog ingredients with quantities and records explicit units', async () => {
  jest.mocked(Ingredient.findOne).mockReturnValueOnce(lean({ _id: 'approved-ingredient' }) as never);
  await processRecipeIngredients({ ...input, ingredients: ['200 g Paradajz'] });
  expect(Ingredient.findOne).toHaveBeenCalledWith(byName(/^paradaj[zž]$/i));
  expect(MeasurementUnit.findOneAndUpdate).toHaveBeenCalledWith(
    { normalizedName: 'gram' },
    { $setOnInsert: { name: 'gram', normalizedName: 'gram', symbol: 'g' } },
    { upsert: true, returnDocument: 'after' },
  );
  expect(reportUnknownIngredients).not.toHaveBeenCalled();
});

it('looks up catalog names with several words after a number or with other characters', async () => {
  jest.mocked(Ingredient.findOne).mockReturnValueOnce(lean({ _id: 'onion' }) as never)
    .mockReturnValueOnce(lean({ _id: 'milk' }) as never);
  await processRecipeIngredients({ ...input, ingredients: ['2 crvena luka', '1 l mleko 2,8%', '3 lista lovora'] });
  expect(jest.mocked(Ingredient.findOne).mock.calls).toEqual([
    [byName(/^[cčć]rvena\s+luka$/i)], [byName(/^mleko\s+2,8%$/i)], [byName(/^li[sš]ta\s+lovora$/i)],
  ]);
  expect(MeasurementUnit.findOneAndUpdate).toHaveBeenCalledTimes(1);
  expect(MeasurementUnit.findOneAndUpdate).toHaveBeenCalledWith({ normalizedName: 'litar' }, expect.anything(), expect.anything());
  expect(reportUnknownIngredients).toHaveBeenCalledWith({ ...input, ingredients: ['3 lista lovora'] });
});

it('does not create a known ingredient again after an admin renames it', async () => {
  jest.mocked(Ingredient.findOne).mockReturnValueOnce(lean({ _id: 'renamed-ingredient', name: 'Mleko' }) as never);
  await processRecipeIngredients({ ...input, ingredients: ['500 ml mlijeka'] });
  expect(Ingredient.findOne).toHaveBeenCalledWith(byName(/^mlijeko$/i, /^mlijeka$/i, /^mleko$/i, /^mleka$/i));
  expect(Ingredient.findOneAndUpdate).not.toHaveBeenCalled();
  expect(MeasurementUnit.findOneAndUpdate).toHaveBeenCalledTimes(1);
  expect(reportUnknownIngredients).not.toHaveBeenCalled();
});

it('recovers recognized ingredient and unit upserts after duplicate-key races', async () => {
  const duplicate = Object.assign(new Error('duplicate key'), { code: 11000 });
  jest.mocked(Ingredient.findOneAndUpdate).mockImplementationOnce(() => { throw duplicate; });
  jest.mocked(Ingredient.findOne).mockImplementation(((filter: object) =>
    lean('normalizedName' in filter ? { _id: 'existing-ingredient' } : null)) as never);
  jest.mocked(MeasurementUnit.findOneAndUpdate).mockImplementationOnce(() => { throw duplicate; });
  jest.mocked(MeasurementUnit.findOne).mockReturnValueOnce(lean({ _id: 'existing-unit' }) as never);

  await expect(processRecipeIngredients(input)).resolves.toBeUndefined();
  expect(Ingredient.findOne).toHaveBeenCalledWith({ normalizedName: 'brašno' });
  expect(MeasurementUnit.findOne).toHaveBeenCalledWith({ normalizedName: 'gram' });
});

it('still reports unknown strings and surfaces catalog failures', async () => {
  jest.mocked(Ingredient.findOneAndUpdate).mockRejectedValueOnce(new Error('catalog unavailable'));

  await expect(processRecipeIngredients(input)).rejects.toThrow('Recipe ingredient processing failed');
  expect(reportUnknownIngredients).toHaveBeenCalledWith({
    ...input,
    ingredients: ['  prstohvat bibera  '],
  });
});

it('does not silently accept a duplicate-key race without a matching catalog row', async () => {
  const duplicate = Object.assign(new Error('duplicate key'), { code: 11000 });
  jest.mocked(Ingredient.findOneAndUpdate).mockImplementationOnce(() => { throw duplicate; });
  jest.mocked(Ingredient.findOne).mockReturnValueOnce(lean(null) as never);

  await expect(processRecipeIngredients(input)).rejects.toThrow('Recipe ingredient processing failed');
});

it('surfaces review-reporting failures to the recipe processing caller', async () => {
  jest.mocked(reportUnknownIngredients).mockRejectedValueOnce(new Error('review service unavailable'));

  await expect(processRecipeIngredients(input)).rejects.toThrow('Recipe ingredient processing failed');
});

it('surfaces exact-catalog lookup failures without submitting an unverified ingredient for review', async () => {
  const lookup = lean(null);
  lookup.lean.mockRejectedValueOnce(new Error('catalog unavailable'));
  jest.mocked(Ingredient.findOne).mockReturnValueOnce(lookup as never);
  const unrecognized = 'unknown exact name';

  await expect(processRecipeIngredients({ ...input, ingredients: [unrecognized] }))
    .rejects.toThrow('Recipe ingredient processing failed');
  expect(reportUnknownIngredients).not.toHaveBeenCalled();
});
