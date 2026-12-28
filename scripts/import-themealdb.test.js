/** @jest-environment node */
'use strict';

const {
  publicMeal, validateTranslation, makeTypeMap, normalizeName, mongoUri, recipeDocument, importOne, ensureIndexes, saveIngredients, lookupMeal,
} = require('./import-themealdb.cjs');

const rawMeal = {
  idMeal: '42', strMeal: 'Soup', strInstructions: 'Cook it.', strCategory: 'Soup',
  strIngredient1: 'Tomato', strMeasure1: '2', strIngredient2: 'Salt', strMeasure2: '',
  strMealThumb: 'https://example.test/image.jpg', strSource: 'https://example.test/recipe',
};
const meal = publicMeal(rawMeal);
const typeId = 'type-id';
const typeMap = makeTypeMap([{ _id: typeId, name: 'Supa' }], { supe_i_corbe: 'Supa' });
const translation = {
  title: 'Supa', shortDescription: 'Ukusna supa.', steps: ['Skuvajte.'],
  ingredients: [{ name: 'Paradajz', measure: '2 komada' }, { name: 'So', measure: '' }],
  categories: ['supe_i_corbe'],
};

describe('TheMealDB importer', () => {
  afterEach(() => jest.restoreAllMocks());

  it('maps public ingredient pairs and preserves attribution without invented timing', () => {
    const translated = validateTranslation(translation, meal, typeMap);
    const doc = recipeDocument(meal, translated, ['ingredient-id'], 'admin-id');
    expect(doc).toMatchObject({
      ingredients: ['2 komada Paradajz', 'So'], ingredientIds: ['ingredient-id'],
      typeIds: [typeId], createdBy: 'admin-id', preparationTime: '', servings: '',
      source: { provider: 'themealdb', externalId: '42', url: 'https://www.themealdb.com/meal/42' },
      media: [{ type: 'image', url: 'https://example.test/image.jpg' }],
    });
    expect(doc.links).toContainEqual({ label: 'Originalni recept', url: 'https://example.test/recipe' });
    expect(() => publicMeal({ ...rawMeal, strIngredient2: '', strMeasure2: '1' })).toThrow();
  });

  it('rejects incomplete translations, missing measurements and invalid types', () => {
    for (const change of [
      { title: '' }, { steps: [] }, { shortDescription: '' },
      { ingredients: [{ name: 'Paradajz', measure: '2' }] },
      { ingredients: [{ name: 'Paradajz', measure: '' }, { name: 'So', measure: '' }] },
      { categories: [] }, { categories: ['pasta'] }, { categories: ['unknown'] },
    ]) expect(() => validateTranslation({ ...translation, ...change }, meal, typeMap)).toThrow();
    expect(() => makeTypeMap([{ _id: typeId, name: 'Supa' }], { supe_i_corbe: 'Nepostojeći' })).toThrow();
  });

  it('resolves all supported semantic labels locally and permits no forced classification', () => {
    const mapping = {
      dorucak: 'dorucak', glavno_jelo: 'glavno jelo', predjelo: 'predjelo',
      pasta: 'pasta', pizze: 'pizze', slatka_jela: 'slatka jela',
      vegetarijanska_hrana: 'vegetarijanska hrana', veganska_hrana: 'veganska hrana',
      dodaci_jelima: 'dodaci jelima', prilozi: 'prilozi', posna_hrana: 'Posna hrana',
      riba_i_morski_plodovi: 'riba i morski plodovi', supe_i_corbe: 'supe i čorbe', salate: 'salate',
    };
    const types = Object.values(mapping).map((name, index) => ({ name, _id: `type-${index}` }));
    const allTypes = makeTypeMap(types, mapping);
    for (const categories of [
      ['pasta', 'vegetarijanska_hrana', 'veganska_hrana', 'posna_hrana'],
      ['glavno_jelo', 'riba_i_morski_plodovi'],
      ['pizze', 'dodaci_jelima', 'prilozi', 'slatka_jela'],
    ]) {
      expect(validateTranslation({ ...translation, categories }, meal, allTypes).typeIds)
        .toEqual(categories.map((category) => allTypes.get(category)));
    }
    expect(() => validateTranslation({ ...translation, categories: [] }, meal, allTypes)).toThrow();
    expect(() => makeTypeMap(types, { rucak: 'glavno jelo' })).toThrow();
    expect(() => validateTranslation({ ...translation, categories: ['hleb'] }, meal, allTypes)).toThrow();
  });

  it('normalizes canonical names and uses the application MongoDB configuration', () => {
    expect(normalizeName('  PARAдаJZ  ')).toBe('paraдаjz');
    expect(normalizeName('  PaRaDAJZ  ')).toBe('paradajz');
    expect(normalizeName('  crni   luk ')).toBe('crni   luk');
    expect(normalizeName(' C\u030CILI ')).toBe('čili');
    expect(mongoUri({ MONGODB_URI: ' mongodb://explicit/db ' })).toBe('mongodb://explicit/db');
    expect(mongoUri({ MONGO_ENV: 'atlas', MONGODB_ATLAS_URI: 'mongodb://atlas/db' })).toBe('mongodb://atlas/db');
    expect(() => mongoUri({ MONGO_ENV: 'atlas' })).toThrow();
    expect(mongoUri({})).toBe('mongodb://127.0.0.1:27017/new-folder');
  });

  it('creates required unique indexes and propagates index creation failures', async () => {
    const recipes = { createIndex: jest.fn().mockResolvedValue('recipes_index') };
    const ingredients = { createIndex: jest.fn().mockRejectedValue(new Error('duplicate key')) };
    await expect(ensureIndexes(recipes, ingredients)).rejects.toThrow('duplicate key');
    expect(recipes.createIndex).toHaveBeenCalledWith(
      { 'source.provider': 1, 'source.externalId': 1 },
      { unique: true, partialFilterExpression: { 'source.externalId': { $exists: true } } },
    );
    expect(ingredients.createIndex).toHaveBeenCalledWith({ normalizedName: 1 }, { unique: true });
  });

  it('stores the requested normalized ingredient name with timestamps', async () => {
    const id = { equals: (other) => other === id };
    const collection = { updateOne: jest.fn(), findOne: jest.fn().mockResolvedValue({ _id: id }) };
    expect(await saveIngredients(collection, [{ name: '  C\u030CILI  ' }])).toEqual([id]);
    expect(collection.updateOne).toHaveBeenCalledWith(
      { normalizedName: 'čili' },
      { $setOnInsert: { name: 'ČILI', normalizedName: 'čili', otherNames: [], createdAt: expect.any(Date), updatedAt: expect.any(Date) } },
      { upsert: true },
    );
  });

  it('retrieves public records by external ID, including unavailable and mismatched records', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ meals: [rawMeal] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ meals: null }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ meals: [rawMeal] }) });
    expect(await lookupMeal('42')).toEqual(meal);
    expect(global.fetch.mock.calls[0][0]).toBe('https://www.themealdb.com/api/json/v1/1/lookup.php?i=42');
    expect(await lookupMeal('43')).toBeNull();
    await expect(lookupMeal('43')).rejects.toThrow('different ID');
  });

  it('does not write anything when translation validation fails', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ ...translation, title: '' }) } }] }),
    });
    const recipes = { insertOne: jest.fn(), updateOne: jest.fn() };
    const ingredients = { updateOne: jest.fn() };
    await expect(importOne({ meal, recipes, ingredients, typeMap, apiKey: 'key', model: 'model' })).rejects.toThrow();
    expect(recipes.insertOne).not.toHaveBeenCalled();
    expect(recipes.updateOne).not.toHaveBeenCalled();
    expect(ingredients.updateOne).not.toHaveBeenCalled();
    expect(JSON.parse(global.fetch.mock.calls[0][1].body).messages[1].content).not.toContain('Supa');
  });

  it('validates but makes no writes in dry-run mode', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(translation) } }] }),
    });
    const recipes = { insertOne: jest.fn(), updateOne: jest.fn() };
    const ingredients = { updateOne: jest.fn() };
    const result = await importOne({ meal, recipes, ingredients, typeMap, apiKey: 'key', model: 'model', dryRun: true });
    expect(result).toBe('would-insert');
    expect(recipes.insertOne).not.toHaveBeenCalled();
    expect(recipes.updateOne).not.toHaveBeenCalled();
    expect(ingredients.updateOne).not.toHaveBeenCalled();
    const prompt = JSON.parse(global.fetch.mock.calls[0][1].body).messages[0].content;
    expect(prompt).toContain('every clearly justified category');
    expect(prompt).toContain('empty categories array');
    expect(prompt).toContain('do not assume fish or seafood automatically qualifies');
    expect(prompt).not.toContain('Supa');
  });

  it('catalogs public ingredients without overwriting existing recipes or sending private fields', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(translation) } }] }),
    });
    const id = { equals: (other) => other === id };
    const ingredients = { updateOne: jest.fn(), findOne: jest.fn().mockResolvedValue({ _id: id }) };
    const recipes = { insertOne: jest.fn(), updateOne: jest.fn() };
    const result = await importOne({ meal, existing: { _id: 'existing', title: 'private-recipe', ingredientIds: [] }, recipes, ingredients, typeMap, apiKey: 'key', model: 'model' });
    expect(result).toBe('cataloged-existing');
    expect(ingredients.updateOne).toHaveBeenCalledTimes(2);
    expect(recipes.insertOne).not.toHaveBeenCalled();
    expect(recipes.updateOne).not.toHaveBeenCalled();
    expect(global.fetch.mock.calls[0][1].body).not.toContain('private-recipe');
  });

  it('handles a concurrent recipe insertion without duplicating it', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(translation) } }] }),
    });
    const id = { equals: (other) => other === id };
    const ingredients = { updateOne: jest.fn(), findOne: jest.fn().mockResolvedValue({ _id: id }) };
    const recipes = {
      insertOne: jest.fn().mockRejectedValue(Object.assign(new Error('duplicate'), { code: 11000 })),
      findOne: jest.fn().mockResolvedValue({ _id: 'winner', ingredientIds: [id] }),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
    };
    const result = await importOne({ meal, recipes, ingredients, adminId: 'admin', typeMap, apiKey: 'key', model: 'model' });
    expect(result).toBe('cataloged-existing');
    expect(recipes.updateOne).not.toHaveBeenCalled();
    expect(recipes.findOne).toHaveBeenCalledWith(
      { 'source.provider': 'themealdb', 'source.externalId': '42' }, expect.any(Object),
    );
  });

  it('inserts new recipes with resolved ingredient IDs', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(translation) } }] }),
    });
    const id = { equals: (other) => other === id };
    const ingredients = { updateOne: jest.fn(), findOne: jest.fn().mockResolvedValue({ _id: id }) };
    const recipes = { insertOne: jest.fn() };
    await expect(importOne({ meal, recipes, ingredients, adminId: 'admin', typeMap, apiKey: 'key', model: 'model' })).resolves.toBe('inserted');
    expect(recipes.insertOne).toHaveBeenCalledWith(expect.objectContaining({ ingredientIds: [id], createdBy: 'admin' }));
  });
});
