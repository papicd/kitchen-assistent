import { render, screen } from '@testing-library/react';
import Home from './page';
import { getActivityFeed, getRecipesPage } from '../lib/api';
import { useAuth } from '../lib/auth';

jest.mock('../lib/api', () => ({
  getActivityFeed: jest.fn(),
  getRecipesPage: jest.fn(),
}));
jest.mock('../lib/auth', () => ({ useAuth: jest.fn() }));
jest.mock('../lib/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const recipe = {
  id: 'recipe-1',
  title: 'Tomato pasta',
  shortDescription: 'A quick meal',
  ingredients: ['tomato'],
  preparationTime: '30 min',
  servings: '2',
  averageRating: 4.8,
  ratingsCount: 12,
  types: [],
  postedByRecommendedUser: false,
  author: {
    id: 'author-1', firstName: 'Ana', lastName: 'Cook', username: 'ana',
    email: 'ana@example.test', isAdmin: false, isRecommended: false,
  },
  media: [{ type: 'image' as const, url: 'https://example.test/recipe.jpg' }],
};

describe('home dashboard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getRecipesPage).mockResolvedValue({
      items: [recipe], total: 1, page: 1, limit: 12, totalPages: 1, hasMore: false,
    });
    jest.mocked(getActivityFeed).mockResolvedValue([]);
    jest.mocked(useAuth).mockReturnValue({
      isLoggedIn: false, token: null, user: null,
    } as ReturnType<typeof useAuth>);
  });

  it('uses the real featured recipe photo and links guests to details', async () => {
    const { container } = render(<Home />);
    expect(await screen.findByText('Tomato pasta')).toBeInTheDocument();
    expect(container.querySelector('img')?.getAttribute('src')).toBe(recipe.media[0].url);
    expect(screen.getByRole('link', { name: /dashboardViewRecipe/ })).toHaveAttribute('href', '/recipes/recipe-1');
    expect(getRecipesPage).toHaveBeenCalledWith({ limit: 12, sort: 'rating' });
  });

  it('links authenticated users to the featured recipe and their kitchen', async () => {
    jest.mocked(useAuth).mockReturnValue({
      isLoggedIn: true, token: 'token', user: { firstName: 'Ana' },
    } as ReturnType<typeof useAuth>);
    render(<Home />);
    expect(await screen.findByRole('link', { name: /dashboardViewRecipe/ })).toHaveAttribute('href', '/recipes/recipe-1');
    expect(screen.getByRole('link', { name: /mealPlanner/ })).toHaveAttribute('href', '/meal-planner');
    expect(getActivityFeed).toHaveBeenCalledWith('token');
  });

  it('provides a browse link when recipes are unavailable', async () => {
    jest.mocked(getRecipesPage).mockRejectedValue(new Error('Unavailable'));
    render(<Home />);
    expect(await screen.findByText('recipesUnavailable')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /homeFeature1/ })[0]).toHaveAttribute('href', '/recipes');
  });
});
