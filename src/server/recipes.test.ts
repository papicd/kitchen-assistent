/** @jest-environment node */

import { executeRecipes } from './recipes';
import { Recipe, User } from './models';

jest.mock('./models', () => ({
  AuditLog: {},
  Notification: {},
  Recipe: { find: jest.fn() },
  RecipeType: {},
  User: { find: jest.fn() },
}));

describe('recipe list images', () => {
  it('includes only the first image in public list results', async () => {
    const authorId = '507f1f77bcf86cd799439011';
    const recipes = [{
      _id: '507f1f77bcf86cd799439012',
      title: 'Pasta',
      shortDescription: 'Dinner',
      ingredients: ['tomato'],
      preparationTime: '20 min',
      servings: '2',
      typeIds: [],
      createdBy: authorId,
      ratings: [],
      media: [
        { type: 'video', url: 'https://example.test/video' },
        { type: 'image', url: 'https://example.test/first.jpg' },
        { type: 'image', url: 'https://example.test/second.jpg' },
        { type: 'pdf', url: 'https://example.test/recipe.pdf' },
      ],
    }];
    const authors = [{
      _id: authorId, firstName: 'Ana', lastName: 'Cook', username: 'ana',
      email: 'ana@example.test', isAdmin: false, isRecommended: false,
    }];
    jest.mocked(Recipe.find).mockReturnValue({
      sort: () => ({ populate: () => ({ lean: async () => recipes }) }),
    } as never);
    jest.mocked(User.find).mockReturnValue({ lean: async () => authors } as never);

    const result = await executeRecipes('GET', [], new URLSearchParams(), {}, null);

    expect(result).toEqual([
      expect.objectContaining({ media: [{ type: 'image', url: 'https://example.test/first.jpg' }] }),
    ]);
  });
});
