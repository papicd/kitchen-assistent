/** @jest-environment node */

import { Types } from 'mongoose';
import { Ingredient, IngredientType, MeasurementUnit, Recipe } from './models';

describe('ingredient type model', () => {
  it('requires a name and a normalized name', async () => {
    await expect(new IngredientType({}).validate()).rejects.toMatchObject({
      errors: { name: expect.anything(), normalizedName: expect.anything() },
    });
  });

  describe('measurement unit model', () => {
    it('requires a name and a normalized name', async () => {
      await expect(new MeasurementUnit({}).validate()).rejects.toMatchObject({
        errors: { name: expect.anything(), normalizedName: expect.anything() },
      });
    });

    it('stores a Serbian unit and its symbol', async () => {
      const unit = new MeasurementUnit({ name: 'gram', normalizedName: 'gram', symbol: 'g' });
      await expect(unit.validate()).resolves.toBeUndefined();
      expect(unit.symbol).toBe('g');
    });
  });

  it('accepts a Serbian ingredient type', async () => {
    const type = new IngredientType({ name: 'Povrće', normalizedName: 'povrće' });
    await expect(type.validate()).resolves.toBeUndefined();
    expect(type._id).toBeInstanceOf(Types.ObjectId);
  });
});

describe('ingredient model', () => {
  it('requires a name and a normalized name', async () => {
    await expect(new Ingredient({}).validate()).rejects.toMatchObject({
      errors: { name: expect.anything(), normalizedName: expect.anything() },
    });
  });

  it('assigns an id to a named ingredient', async () => {
    const ingredient = new Ingredient({ name: 'Paradajz', normalizedName: 'paradajz' });

    await expect(ingredient.validate()).resolves.toBeUndefined();
    expect(ingredient._id).toBeInstanceOf(Types.ObjectId);
  });

  it('accepts a variant and ingredient type while leaving them optional', async () => {
    const typeId = new Types.ObjectId();
    const ingredient = new Ingredient({ name: 'Piletina', normalizedName: 'piletina krilca', variant: 'Krilca', typeId });
    await expect(ingredient.validate()).resolves.toBeUndefined();
    expect(ingredient.variant).toBe('Krilca');
    expect(ingredient.typeId).toEqual(typeId);
    const legacy = new Ingredient({ name: 'Piletina', normalizedName: 'piletina' });
    await expect(legacy.validate()).resolves.toBeUndefined();
    expect(legacy.variant).toBeNull();
    expect(legacy.typeId).toBeNull();
    expect(legacy.otherNames).toEqual([]);
    ingredient.otherNames = ['pileća krilca'];
    await expect(ingredient.validate()).resolves.toBeUndefined();
    expect(ingredient.otherNames).toEqual(['pileća krilca']);
  });

  it('preserves string ingredients while accepting ingredient references', async () => {
    const ingredientId = new Types.ObjectId();
    const recipe = new Recipe({
      title: 'Recept',
      shortDescription: 'Opis',
      createdBy: new Types.ObjectId(),
      ingredients: ['2 paradajza'],
      ingredientIds: [ingredientId],
    });

    await expect(recipe.validate()).resolves.toBeUndefined();
    expect(recipe.ingredients).toEqual(['2 paradajza']);
    expect(recipe.ingredientIds).toEqual([ingredientId]);
  });
});
