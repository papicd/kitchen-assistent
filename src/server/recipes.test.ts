/** @jest-environment node */

import { executeRecipes } from './recipes';
import { AuditLog, Ingredient, Notification, Recipe, RecipeType, User } from './models';
import { Types } from 'mongoose';
import { processRecipeIngredients } from './ingredient-catalog';

jest.mock('./models', () => ({
  AuditLog: { create: jest.fn() },
  Ingredient: { find: jest.fn().mockReturnValue({
    select: jest.fn().mockReturnThis(), limit: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue([]),
  }) },
  Notification: { insertMany: jest.fn(), updateOne: jest.fn(), deleteOne: jest.fn() },
  Recipe: { countDocuments: jest.fn(), find: jest.fn(), findById: jest.fn(), create: jest.fn(), findByIdAndUpdate: jest.fn(), updateOne: jest.fn() },
  RecipeType: { countDocuments: jest.fn() },
  User: { find: jest.fn(), findById: jest.fn() },
}));
jest.mock('./ingredient-catalog', () => ({ processRecipeIngredients: jest.fn() }));

describe('public user recipe browse', () => {
  it('excludes the admin author and preserves browse filters and pagination for guests', async () => {
    const adminId = '507f1f77bcf86cd799439010';
    const authorId = '507f1f77bcf86cd799439011';
    const recipeId = '507f1f77bcf86cd799439012';
    const typeId = '507f1f77bcf86cd799439014';
    const recipe = {
      _id: recipeId, title: 'Pasta', shortDescription: 'Dinner', ingredients: ['tomato'],
      preparationTime: '20 min', servings: '2', typeIds: [], createdBy: authorId,
      ratings: [], postedByRecommendedUser: true,
    };
    const recipeQuery = {
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      populate: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([recipe]),
    };
    const adminQuery = {
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([{ _id: adminId }]),
    };
    const authorQuery = { lean: jest.fn().mockResolvedValue([{
      _id: authorId, firstName: 'Ana', lastName: 'Cook', username: 'ana',
      email: 'ana@example.test', isAdmin: false, isRecommended: false,
    }]) };
    jest.mocked(User.find).mockReturnValueOnce(adminQuery as never).mockReturnValueOnce(authorQuery as never);
    jest.mocked(Recipe.countDocuments).mockResolvedValue(3 as never);
    jest.mocked(Recipe.find).mockReturnValue(recipeQuery as never);

    const params = new URLSearchParams({
      query: 'pasta',
      typeIds: typeId,
      recommendedOnly: 'true',
      minRating: '4.5',
      page: '2',
      limit: '1',
    });

    const result = await executeRecipes('GET', ['user-recipes'], params, {}, null);

    const expectedFilter = {
      $and: [
        { title: /pa[sš]ta/i },
        { typeIds: { $in: [new Types.ObjectId(typeId)] } },
      ],
      createdBy: { $nin: [new Types.ObjectId(adminId)] },
      postedByRecommendedUser: true,
      $expr: { $gte: [{ $ifNull: [{ $avg: '$ratings.value' }, 0] }, 4.5] },
    };
    expect(User.find).toHaveBeenNthCalledWith(1, { username: 'admin' });
    expect(adminQuery.select).toHaveBeenCalledWith('_id');
    expect(Recipe.countDocuments).toHaveBeenCalledWith(expectedFilter);
    expect(Recipe.find).toHaveBeenCalledWith(expectedFilter);
    expect(recipeQuery.skip).toHaveBeenCalledWith(1);
    expect(recipeQuery.limit).toHaveBeenCalledWith(1);
    expect(result).toEqual({
      items: [expect.objectContaining({
        id: recipeId,
        author: expect.objectContaining({ id: authorId, username: 'ana' }),
      })],
      total: 3,
      page: 2,
      limit: 1,
      totalPages: 3,
      hasMore: true,
    });
  });
});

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
    ['PATCH', ['507f1f77bcf86cd799439012', 'comments', '507f1f77bcf86cd799439015']],
    ['DELETE', ['507f1f77bcf86cd799439012', 'comments', '507f1f77bcf86cd799439015']],
  ])('requires authentication for %s %j', async (method, path) => {
    await expect(executeRecipes(method, path, new URLSearchParams(), {}, null))
      .rejects.toMatchObject({ status: 401 });
  });
});

describe('recipe comment changes', () => {
  const recipeAuthorId = '507f1f77bcf86cd799439011';
  const recipeId = '507f1f77bcf86cd799439012';
  const commenterId = '507f1f77bcf86cd799439013';
  const adminId = '507f1f77bcf86cd799439014';
  const commentId = '507f1f77bcf86cd799439015';
  const path = [recipeId, 'comments', commentId];
  const recipe = {
    _id: recipeId, title: 'Pasta', shortDescription: 'Dinner', description: '', ingredients: [], steps: [],
    preparationTime: '', servings: '', typeIds: [], createdBy: recipeAuthorId, ratings: [],
    comments: [
      { _id: '507f1f77bcf86cd799439016', userId: recipeAuthorId, text: 'Enjoy!', createdAt: new Date('2024-01-01T00:00:00Z') },
      { _id: commentId, userId: commenterId, text: 'Great!', createdAt: new Date('2024-01-02T00:00:00Z') },
    ],
  };
  const commenter = { id: commenterId, isAdmin: false };
  const recipeAuthor = { id: recipeAuthorId, isAdmin: false };
  const admin = { id: adminId, isAdmin: true };
  const target = { _id: new Types.ObjectId(recipeId), 'comments._id': new Types.ObjectId(commentId) };
  const notification = {
    userId: recipeAuthorId, type: 'comment', recipeId: new Types.ObjectId(recipeId), actorUserId: commenterId, commentText: 'Great!',
  };
  const change = (method: string, auth: typeof admin, body: Record<string, unknown> = {}, to = path) =>
    executeRecipes(method, to, new URLSearchParams(), body, auth);

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const query = { select: () => query, populate: () => query, lean: async () => recipe };
    jest.mocked(Recipe.findById).mockReturnValue(query as never);
    jest.mocked(Recipe.updateOne).mockResolvedValue({ matchedCount: 1 } as never);
    jest.mocked(User.find).mockReset().mockReturnValue({ lean: async () => [
      { _id: adminId, username: 'boss' }, { _id: commenterId, username: 'ana' },
    ] } as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('lets the author edit a comment and updates the recipe author notification', async () => {
    const result = await change('PATCH', commenter, { text: '  Even better!  ' });

    expect(Recipe.updateOne).toHaveBeenCalledWith(target, { $set: { 'comments.$.text': 'Even better!' } });
    expect(Notification.updateOne).toHaveBeenCalledWith(notification, { $set: { commentText: 'Even better!' } });
    expect(AuditLog.create).not.toHaveBeenCalled();
    expect(result).toMatchObject({ id: recipeId, comments: [{ text: 'Enjoy!' }, { id: commentId, author: { username: 'ana' } }] });
  });

  it('lets the author delete a comment together with its notification', async () => {
    await expect(change('DELETE', commenter)).resolves.toMatchObject({ id: recipeId });

    expect(Recipe.updateOne).toHaveBeenCalledWith(target, { $pull: { comments: { _id: new Types.ObjectId(commentId) } } });
    expect(Notification.deleteOne).toHaveBeenCalledWith(notification);
    expect(AuditLog.create).not.toHaveBeenCalled();
  });

  it('lets an admin delete the comment of another user and records it in the audit log', async () => {
    await expect(change('DELETE', admin)).resolves.toMatchObject({ id: recipeId });

    expect(Recipe.updateOne).toHaveBeenCalledWith(target, { $pull: { comments: { _id: new Types.ObjectId(commentId) } } });
    expect(Notification.deleteOne).toHaveBeenCalledWith(notification);
    expect(AuditLog.create).toHaveBeenCalledWith({
      adminId, adminUsername: 'boss', action: 'delete_comment', targetId: commentId, targetName: '@ana · Pasta',
    });
  });

  it.each([
    ['PATCH', 'an admin', admin],
    ['PATCH', 'the recipe author', recipeAuthor],
    ['DELETE', 'the recipe author', recipeAuthor],
    ['DELETE', 'an unrelated user', { id: '507f1f77bcf86cd799439017', isAdmin: false }],
  ])('denies %s to %s', async (method, _who, auth) => {
    await expect(change(method, auth, { text: 'Changed' })).rejects.toMatchObject({ status: 403 });
    expect(Recipe.updateOne).not.toHaveBeenCalled();
    expect(Notification.updateOne).not.toHaveBeenCalled();
    expect(Notification.deleteOne).not.toHaveBeenCalled();
  });

  it.each([
    ['POST', [recipeId, 'comments']],
    ['PATCH', path],
  ])('validates the comment text on %s', async (method, to) => {
    for (const text of [undefined, 5, '   ', 'x'.repeat(1001)]) {
      await expect(change(method, commenter, { text }, to)).rejects.toMatchObject({ status: 400 });
    }
    expect(Recipe.findById).not.toHaveBeenCalled();
  });

  it('reports invalid, missing and concurrently deleted comments', async () => {
    await expect(change('DELETE', admin, {}, [recipeId, 'comments', 'nope'])).rejects.toMatchObject({ status: 400 });
    await expect(change('DELETE', admin, {}, [recipeId, 'comments', adminId]))
      .rejects.toMatchObject({ status: 404, message: 'Komentar nije pronadjen' });
    jest.mocked(Recipe.findById).mockReturnValueOnce({ select: () => ({ lean: async () => null }) } as never);
    await expect(change('DELETE', admin)).rejects.toMatchObject({ status: 404, message: 'Recept nije pronadjen' });
    expect(Recipe.updateOne).not.toHaveBeenCalled();

    jest.mocked(Recipe.updateOne).mockResolvedValueOnce({ matchedCount: 0 } as never);
    await expect(change('PATCH', commenter, { text: 'Changed' }))
      .rejects.toMatchObject({ status: 404, message: 'Komentar nije pronadjen' });
    expect(Notification.updateOne).not.toHaveBeenCalled();
  });

  it('completes the deletion when the notification and audit log are unavailable', async () => {
    jest.mocked(Notification.deleteOne).mockRejectedValueOnce(new Error('unavailable'));
    jest.mocked(AuditLog.create).mockRejectedValueOnce(new Error('unavailable'));

    await expect(change('DELETE', admin)).resolves.toMatchObject({ id: recipeId });
    expect(console.error).toHaveBeenCalledTimes(2);
  });
});

describe('recipe ingredient processing integration', () => {
  const authorId = '507f1f77bcf86cd799439011';
  const recipeId = '507f1f77bcf86cd799439012';
  const typeId = '507f1f77bcf86cd799439014';
  const recipe = {
    _id: recipeId, title: 'Pogača', shortDescription: 'Domaća', description: '',
    ingredients: ['500 grama brašna', 'prstohvat bibera'], steps: ['Pomešati'], preparationTime: '',
    servings: '', typeIds: [], createdBy: authorId, postedByRecommendedUser: false,
    ratings: [], comments: [],
  };
  const author = {
    _id: authorId, firstName: 'Ana', lastName: 'Cook', username: 'ana',
    email: 'ana@example.test', isAdmin: false, isRecommended: false,
  };
  const detailQuery = {
    populate: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(recipe),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.mocked(RecipeType.countDocuments).mockResolvedValue(1 as never);
    jest.mocked(Recipe.findById).mockReturnValue(detailQuery as never);
    jest.mocked(User.find).mockReset();
    jest.mocked(User.find).mockReturnValueOnce({
      select: () => ({ lean: async () => [] }),
    } as never).mockReturnValueOnce({ lean: async () => [author] } as never)
      .mockReturnValue({ lean: async () => [] } as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('saves recipe text unchanged and flags ingredient-processing failure on create', async () => {
    const savedRecipe = { ...recipe };
    jest.mocked(User.findById).mockReturnValue({ lean: async () => ({ isRecommended: false }) } as never);
    jest.mocked(Recipe.create).mockResolvedValue(savedRecipe as never);
    jest.mocked(processRecipeIngredients).mockImplementationOnce(async () => {
      expect(Recipe.create).toHaveBeenCalled();
      throw new Error('catalog unavailable');
    });

    const result = await executeRecipes('POST', [], new URLSearchParams(), {
      title: 'Pogača', shortDescription: 'Domaća',
      ingredients: ['500 grama brašna', 'prstohvat bibera'], steps: ['Pomešati'],
      typeIds: [typeId],
    }, { id: authorId, isAdmin: false });

    expect(Recipe.create).toHaveBeenCalledWith(expect.objectContaining({
      ingredients: ['500 grama brašna', 'prstohvat bibera'],
    }));
    expect(processRecipeIngredients).toHaveBeenCalledWith({
      recipeId, recipeTitle: 'Pogača', actorUserId: authorId,
      ingredients: ['500 grama brašna', 'prstohvat bibera'],
    });
    expect(result).toMatchObject({
      id: recipeId,
      ingredients: ['500 grama brašna', 'prstohvat bibera'],
      ingredientProcessingFailed: true,
    });
    expect(console.error).toHaveBeenCalledWith('Failed to process recipe ingredients:', expect.any(Error));
  });

  it('runs ingredient processing after the normal update and reports failures in its response', async () => {
    const updatedRecipe = { ...recipe, title: 'Pogača sa sirom' };
    jest.mocked(Recipe.findById).mockReturnValueOnce({ createdBy: authorId } as never).mockReturnValueOnce(detailQuery as never);
    jest.mocked(Recipe.findByIdAndUpdate).mockResolvedValue(updatedRecipe as never);
    jest.mocked(processRecipeIngredients).mockRejectedValueOnce(new Error('review service unavailable'));

    const result = await executeRecipes('PUT', [recipeId], new URLSearchParams(), {
      title: updatedRecipe.title, shortDescription: updatedRecipe.shortDescription,
      ingredients: ['500 grama brašna', 'prstohvat bibera'], steps: ['Pomešati'],
      typeIds: [typeId],
    }, { id: authorId, isAdmin: false });

    expect(processRecipeIngredients).toHaveBeenCalledWith({
      recipeId, recipeTitle: 'Pogača sa sirom', actorUserId: authorId,
      ingredients: ['500 grama brašna', 'prstohvat bibera'],
    });
    expect(result).toMatchObject({ ingredientProcessingFailed: true });
    expect(console.error).toHaveBeenCalledWith('Failed to process recipe ingredients:', expect.any(Error));
  });
});

describe('alias-aware recipe ingredient search', () => {
  const catalog = [
    { name: 'Mlijeko', variant: null, otherNames: ['mlijeka', 'mleko', 'mleka'], normalizedName: 'mlijeko' },
    { name: 'Ulje', variant: null, otherNames: ['ulja'], normalizedName: 'ulje' },
    { name: 'Sir', variant: null, otherNames: ['zuti sir'], normalizedName: 'sir' },
    { name: 'Žuti sir', variant: null, otherNames: ['kackavalj'], normalizedName: 'žuti sir' },
    { name: 'Brašno', variant: 'integralno', otherNames: ['celozrno brašno'], normalizedName: 'brašno integralno' },
  ];
  const authorId = '507f1f77bcf86cd799439011';
  const typeId = '507f1f77bcf86cd799439014';
  const makeRecipe = (id: string, ingredients: string[], title = 'Obrok', description = '', types: string[] = []) => ({
    _id: id, title, description, shortDescription: '', ingredients, preparationTime: '', servings: '',
    typeIds: types, createdBy: authorId, ratings: [], createdAt: new Date('2024-01-01'),
  });
  const recipes = [
    makeRecipe('milk-oil', ['2 dl mleka', 'kašika ulja']),
    makeRecipe('milk', ['mlijeka', 'mleko']),
    makeRecipe('oil', ['ulja']),
    makeRecipe('mixed', ['mleka'], 'Ulje u nazivu'),
    makeRecipe('title', [], 'Mlijeko u nazivu'),
    makeRecipe('description', [], 'Obrok', 'mlijeko u opisu'),
    makeRecipe('similar', ['melko']),
  ];
  const matches = (recipe: typeof recipes[number], filter: Record<string, unknown>): boolean => {
    return Object.entries(filter).every(([key, value]) => {
      if (key === '$and') return (value as Record<string, unknown>[]).every((clause) => matches(recipe, clause));
      if (key === '$or') return (value as Record<string, unknown>[]).some((clause) => matches(recipe, clause));
      if (key === 'typeIds') return (value as { $in: Types.ObjectId[] }).$in.some((id) => recipe.typeIds.includes(String(id)));
      const field = recipe[key as keyof typeof recipe];
      return Array.isArray(field) ? field.some((item) => (value as RegExp).test(item)) : (value as RegExp).test(String(field));
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(Ingredient.find).mockImplementation(((filter: { $or: Record<string, unknown>[] }) => {
      const found = catalog.filter((row) => filter.$or.some((clause) => {
        if (clause.normalizedName) return (clause.normalizedName as RegExp).test(row.normalizedName);
        if (clause.otherNames) return row.otherNames.some((name) => (clause.otherNames as RegExp).test(name));
        return !row.variant && (clause.name as RegExp).test(row.name);
      })).slice(0, 2);
      return { select: () => ({ limit: () => ({ lean: async () => found }) }) };
    }) as never);
    jest.mocked(Recipe.find).mockImplementation(((filter: Record<string, unknown>) => ({
      sort: () => ({ populate: () => ({ lean: async () => recipes.filter((recipe) => matches(recipe, filter)) }) }),
    })) as never);
    jest.mocked(User.find).mockReturnValue({ lean: async () => [] } as never);
  });

  it('expands canonical and alias queries only in ingredients and scores each requested term once', async () => {
    const params = new URLSearchParams();
    params.append('ingredient', 'Mlijeko');
    params.append('ingredient', 'ulje');
    const result = await executeRecipes('GET', ['search'], params, {}, null) as unknown as { id: string; matchedGroceries: number }[];
    expect(result.map(({ id, matchedGroceries }) => [id, matchedGroceries])).toEqual([
      ['milk-oil', 2], ['milk', 1], ['oil', 1], ['mixed', 1], ['title', 0], ['description', 0],
    ]);
    expect(Recipe.find).toHaveBeenLastCalledWith({ $or: expect.arrayContaining([
      { ingredients: /mleka/i }, { ingredients: /ulja/i },
      { title: /mlijeko/i }, { description: /mlijeko/i },
    ]) });
    expect((jest.mocked(Recipe.find).mock.calls[0][0] as unknown as { $or: object[] }).$or).not.toContainEqual({ title: /mleka/i });

    const aliasResult = await executeRecipes('GET', ['search'], new URLSearchParams('ingredient=mleka'), {}, null) as { id: string }[];
    expect(aliasResult.map((item) => item.id)).toEqual(['milk-oil', 'milk', 'mixed']);
  });

  it('keeps browse ingredient filters ANDed and ranks alias matches using the same names', async () => {
    const result = await executeRecipes('GET', ['browse'], new URLSearchParams({
      groceries: 'Mlijeko Ulje', page: '1', limit: '1',
    }), {}, null) as unknown as { items: { id: string; matchedGroceries: number }[]; total: number };
    expect(result.total).toBe(2);
    expect(result.items).toEqual([expect.objectContaining({ id: 'milk-oil', matchedGroceries: 2 })]);
    expect(Recipe.find).toHaveBeenLastCalledWith({ $and: [
      { $or: expect.arrayContaining([{ ingredients: /mleka/i }, { title: /mlijeko/i }]) },
      { $or: expect.arrayContaining([{ ingredients: /ulja/i }, { title: /ulje/i }]) },
    ] });
  });

  it('does not expand ambiguous names or close spellings, and handles Serbian accents and variants', async () => {
    await executeRecipes('GET', ['search'], new URLSearchParams('ingredient=zuti+sir'), {}, null);
    expect(Recipe.find).toHaveBeenLastCalledWith({ $or: [
      { ingredients: /[zž]uti [sš]ir/i }, { title: /[zž]uti [sš]ir/i }, { description: /[zž]uti [sš]ir/i },
    ] });
    await executeRecipes('GET', ['search'], new URLSearchParams('ingredient=melko'), {}, null);
    expect(Recipe.find).toHaveBeenLastCalledWith({ $or: [
      { ingredients: /melko/i }, { title: /melko/i }, { description: /melko/i },
    ] });
    await executeRecipes('GET', ['search'], new URLSearchParams('ingredient=brasno+integralno'), {}, null);
    expect(Recipe.find).toHaveBeenLastCalledWith({ $or: expect.arrayContaining([
      { ingredients: /[cčć]elo[zž]rno bra[sš]no/i },
    ]) });
  });

  it('preserves type-only, legacy q and regex escaping behavior without unnecessary lookups', async () => {
    expect(await executeRecipes('GET', ['search'], new URLSearchParams(), {}, null)).toEqual([]);
    await executeRecipes('GET', ['search'], new URLSearchParams({ typeIds: typeId }), {}, null);
    expect(Ingredient.find).not.toHaveBeenCalled();
    expect(Recipe.find).toHaveBeenLastCalledWith({ typeIds: { $in: [new Types.ObjectId(typeId)] } });
    await executeRecipes('GET', ['search'], new URLSearchParams({ q: 'Mlijeko', typeIds: typeId }), {}, null);
    expect(Recipe.find).toHaveBeenLastCalledWith({ $and: [
      { $or: expect.arrayContaining([{ ingredients: /mleka/i }, { title: /mlijeko/i }]) },
      { typeIds: { $in: [new Types.ObjectId(typeId)] } },
    ] });
    await executeRecipes('GET', ['search'], new URLSearchParams({ q: 'milk+ oil' }), {}, null);
    expect(Recipe.find).toHaveBeenLastCalledWith({ $or: expect.arrayContaining([
      { ingredients: /milk\+/i }, { title: /oil/i },
    ]) });
  });

  it('bounds catalog lookups and retains original search terms beyond the bound', async () => {
    const params = new URLSearchParams();
    for (let i = 0; i < 35; i++) params.append('ingredient', `unknown${i}`);
    params.append('ingredient', 'x'.repeat(129));
    await executeRecipes('GET', ['search'], params, {}, null);
    expect(Ingredient.find).toHaveBeenCalledTimes(32);
    expect(Recipe.find).toHaveBeenLastCalledWith({ $or: expect.arrayContaining([
      { ingredients: /unknown34/i }, { title: new RegExp('x'.repeat(129), 'i') },
    ]) });
  });

  it('uses long lists of alternative names within a bounded query', async () => {
    const tooLong = 'y'.repeat(129);
    const row = { name: 'Mlijeko', variant: null, otherNames: [tooLong, ...Array.from({ length: 100 }, (_, i) => `naziv ${i}`)] };
    jest.mocked(Ingredient.find).mockReturnValue({ select: () => ({ limit: () => ({ lean: async () => [row] }) }) } as never);
    const searchedNames = async (terms: string[]) => {
      await executeRecipes('GET', ['search'], new URLSearchParams(terms.map((term) => ['ingredient', term])), {}, null);
      const [filter] = jest.mocked(Recipe.find).mock.lastCall as unknown as [{ $or: { ingredients?: RegExp }[] }];
      return filter.$or.flatMap((clause) => clause.ingredients ? [clause.ingredients.source] : []);
    };

    const names = await searchedNames(['mlijeko']);
    expect(names).toEqual(expect.arrayContaining(['mlijeko', 'na[zž]iv 0', 'na[zž]iv 99']));
    expect(names).not.toContain(tooLong);
    expect(await searchedNames(Array.from({ length: 32 }, (_, i) => `naziv ${i}`))).toHaveLength(2048);
  });
});
