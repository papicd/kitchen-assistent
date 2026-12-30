import { ApiError, AuthError, deleteRecipeComment, getAdminComments, getRecipe, getRecipeTypes, getRecipesPage, getUserRecipesPage, searchIngredients, searchRecipes, updateRecipeComment } from './api';

describe('api module', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (global.fetch as unknown as jest.Mock) = jest.fn();
  });

  it('constructs ApiError with status', () => {
    const err = new ApiError('Oops', 500);
    expect(err.message).toBe('Oops');
    expect(err.status).toBe(500);
    expect(err.name).toBe('ApiError');
  });

  it('requests the paginated admin comments feed with authentication', async () => {
    const fetchMock = global.fetch as unknown as jest.Mock;
    const response = { items: [], total: 0, page: 2, limit: 10, totalPages: 1, hasMore: false };
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => response });
    expect(await getAdminComments('token', { page: 2, limit: 10 })).toEqual(response);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/users/admin/comments?page=2&limit=10');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(`Bearer ${'token'}`);
  });

  it('edits and deletes a recipe comment with authentication', async () => {
    const fetchMock = global.fetch as unknown as jest.Mock;
    const recipe = { id: 'recipe-id', comments: [] };
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => recipe });

    expect(await updateRecipeComment('recipe-id', 'comment-id', 'Changed', 'token')).toEqual(recipe);
    expect(await deleteRecipeComment('recipe-id', 'comment-id', 'token')).toEqual(recipe);
    for (const [url, options] of fetchMock.mock.calls) {
      expect(url).toBe('/api/recipes/recipe-id/comments/comment-id');
      expect(options.headers.Authorization).toContain('token');
    }
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'PATCH', body: '{"text":"Changed"}' });
    expect(fetchMock.mock.calls[1][1].method).toBe('DELETE');
  });

  it('constructs AuthError with default message', () => {
    const err = new AuthError();
    expect(err.message).toBe('Morate se ponovo prijaviti');
    expect(err.name).toBe('AuthError');
  });

  it('encodes ingredient suggestions query and propagates API errors', async () => {
    const fetchMock = global.fetch as unknown as jest.Mock;
    const items = [{ id: '1', name: 'Crni luk' }];
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => items });
    expect(await searchIngredients('crni & luk')).toEqual(items);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/ingredients?q=crni+%26+luk');

    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({ message: 'Internal server error' }) });
    await expect(searchIngredients('cr')).rejects.toMatchObject({ name: 'ApiError', status: 500 });
  });

  it('passes each ingredient as a separate recipe search parameter', async () => {
    const fetchMock = global.fetch as unknown as jest.Mock;
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => [] });

    await searchRecipes('', 'token', ['type1', 'type2'], ['crni luk', 'so & biber']);
    const [url, options] = fetchMock.mock.calls[0];
    const params = new URLSearchParams(url.split('?')[1]);
    expect(params.get('q')).toBe('');
    expect(params.get('typeIds')).toBe('type1,type2');
    expect(params.getAll('ingredient')).toEqual(['crni luk', 'so & biber']);
    expect(options.headers.Authorization).toBe('Bearer token');

    await searchRecipes('pasta', 'token');
    const defaultParams = new URLSearchParams(fetchMock.mock.calls[1][0].split('?')[1]);
    expect(defaultParams.getAll('ingredient')).toEqual([]);
    expect(defaultParams.get('typeIds')).toBeNull();
  });

  it('allows guest detail and ingredient searches while forwarding supplied tokens', async () => {
    const fetchMock = global.fetch as unknown as jest.Mock;
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });

    await getRecipe('recipe-id');
    await getRecipe('recipe-id', null);
    await searchRecipes('pasta');
    await searchRecipes('', null, [], ['crni luk']);
    for (const [, options] of fetchMock.mock.calls) {
      expect(options.headers.Authorization).toBeUndefined();
    }
    expect(fetchMock.mock.calls[3][0]).toContain('ingredient=crni+luk');

    await getRecipe('recipe-id', 'token');
    expect(fetchMock.mock.calls[4][1].headers.Authorization).toBe(`Bearer ${'token'}`);
  });

  it('builds browse query params correctly', async () => {
    const fetchMock = global.fetch as unknown as jest.Mock;
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ items: [], total: 0, page: 1, limit: 20, totalPages: 1, hasMore: false }),
    });

    await getRecipesPage({
      query: ' pasta ',
      groceries: 'egg milk',
      typeIds: ['1', '2'],
      minRating: 4,
      maxPreparationMinutes: 30,
      recommendedOnly: true,
      page: 2,
      limit: 15,
      sort: 'rating',
    });

    const [url] = fetchMock.mock.calls[0];
    expect(url).toMatch(/^\/api\/recipes\/browse\?/);
    expect(url).toContain('query=pasta');
    expect(url).toContain('groceries=egg+milk');
    expect(url).toContain('typeIds=1%2C2');
    expect(url).toContain('minRating=4');
    expect(url).toContain('maxPreparationMinutes=30');
    expect(url).toContain('recommendedOnly=true');
    expect(url).toContain('page=2');
    expect(url).toContain('limit=15');
    expect(url).toContain('sort=rating');
  });

  it('uses the same browse filters for guest user recipes', async () => {
    const fetchMock = global.fetch as unknown as jest.Mock;
    const response = { items: [], total: 0, page: 2, limit: 15, totalPages: 0, hasMore: false };
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => response });
    const filters = {
      query: ' pasta ', groceries: ' egg & milk ', typeIds: ['1', '2'],
      minRating: 4, maxPreparationMinutes: 30, recommendedOnly: false,
      page: 2, limit: 15, sort: 'rating' as const,
    };

    await getRecipesPage(filters);
    expect(await getUserRecipesPage(filters)).toEqual(response);
    const [allUrl] = fetchMock.mock.calls[0];
    const [userUrl, options] = fetchMock.mock.calls[1];
    expect(userUrl).toBe(allUrl.replace('/recipes/browse', '/recipes/user-recipes'));
    expect(options.headers.Authorization).toBeUndefined();
    await getUserRecipesPage();
    expect(fetchMock.mock.calls[2][0]).toBe('/api/recipes/user-recipes');
  });

  it('caches recipe types after first request', async () => {
    const fetchMock = global.fetch as unknown as jest.Mock;
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ([{ id: '1', name: 'Soup', color: '#fff' }]),
    });

    const first = await getRecipeTypes();
    const second = await getRecipeTypes();

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
