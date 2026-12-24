import { ApiError, AuthError, getRecipeTypes, getRecipesPage } from './api';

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

  it('constructs AuthError with default message', () => {
    const err = new AuthError();
    expect(err.message).toBe('Morate se ponovo prijaviti');
    expect(err.name).toBe('AuthError');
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
