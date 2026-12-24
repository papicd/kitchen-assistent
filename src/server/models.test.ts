/** @jest-environment node */

import { Types } from 'mongoose';
import { Ingredient, Recipe } from './models';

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
