/** @jest-environment node */

import { executeRecipes } from './recipes';
import { Recipe, User } from './models';

jest.mock('./models', () => ({
  AuditLog: {},
  Notification: {},
  Recipe: { find: jest.fn(), findById: jest.fn() },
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

  it('searches and scores multi-word ingredients as individual phrases', async () => {
    const authorId = '507f1f77bcf86cd799439011';
    const recipes = [{
      _id: '507f1f77bcf86cd799439012', title: 'Ručak', shortDescription: 'Opis',
      ingredients: ['2 crna luka', 'maslinovo ulje'], preparationTime: '', servings: '',
      typeIds: [], createdBy: authorId, ratings: [],
    }];
    jest.mocked(Recipe.find).mockReturnValue({
      sort: () => ({ populate: () => ({ lean: async () => recipes }) }),
    } as never);
    jest.mocked(User.find).mockReturnValue({ lean: async () => [] } as never);

    const params = new URLSearchParams();
    params.append('ingredient', 'crna luka');
    params.append('ingredient', 'maslinovo ulje');
    const result = await executeRecipes('GET', ['search'], params, {}, null);

    expect(Recipe.find).toHaveBeenLastCalledWith({
      $or: expect.arrayContaining([
        { ingredients: /[cčć]rna luka/i },
        { ingredients: /ma[sš]linovo ulje/i },
      ]),
    });
    expect(result).toEqual([expect.objectContaining({ matchedGroceries: 2 })]);
  });

  it('returns comments and ratings for guests and the personal rating for authenticated users', async () => {
    const authorId = '507f1f77bcf86cd799439011';
    const recipeId = '507f1f77bcf86cd799439012';
    const userId = '507f1f77bcf86cd799439013';
    const recipe = {
      _id: recipeId, title: 'Pasta', shortDescription: 'Dinner', description: 'Good',
      ingredients: ['tomato'], steps: ['Cook'], preparationTime: '', servings: '', typeIds: [],
      createdBy: authorId, ratings: [{ userId, value: 5 }, { userId: authorId, value: 3 }],
      comments: [{ _id: 'comment', userId, text: 'Great!', createdAt: new Date('2024-01-01T00:00:00Z') }],
    };
    jest.mocked(Recipe.findById).mockReturnValue({
      populate: () => ({ lean: async () => recipe }),
    } as never);
    jest.mocked(User.find).mockReturnValue({ lean: async () => [
      { _id: userId, firstName: 'Ana', username: 'ana' },
    ] } as never);

    const guest = await executeRecipes('GET', [recipeId], new URLSearchParams(), {}, null);
    expect(guest).toMatchObject({
      averageRating: 4, ratingsCount: 2, currentUserRating: null,
      comments: [{ text: 'Great!', author: { id: userId, username: 'ana' } }],
    });
    const authenticated = await executeRecipes('GET', [recipeId], new URLSearchParams(), {}, { id: userId, isAdmin: false });
    expect(authenticated).toMatchObject({ averageRating: 4, currentUserRating: 5 });
  });

  it.each([
    ['GET', ['mine']], ['GET', ['saved']], ['GET', ['rated']], ['GET', ['not-an-id']],
    ['POST', []], ['PUT', ['507f1f77bcf86cd799439012']], ['DELETE', ['507f1f77bcf86cd799439012']],
    ['POST', ['507f1f77bcf86cd799439012', 'comments']],
    ['POST', ['507f1f77bcf86cd799439012', 'rating']],
    ['POST', ['507f1f77bcf86cd799439012', 'save']],
  ])('requires authentication for %s %j', async (method, path) => {
    await expect(executeRecipes(method, path, new URLSearchParams(), {}, null))
      .rejects.toMatchObject({ status: 401 });
  });
});
