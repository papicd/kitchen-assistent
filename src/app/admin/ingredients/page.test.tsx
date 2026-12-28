import { act, fireEvent, render, screen } from '@testing-library/react';
import IngredientReviewPage from './page';

const showApiError = jest.fn();
const showSuccess = jest.fn();
const auth = { user: { isAdmin: true }, token: 'token', isLoggedIn: true, showApiError, showSuccess };
jest.mock('../../../lib/auth', () => ({ useAuth: () => auth }));
jest.mock('../../../lib/useTranslation', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});
jest.mock('../../../components/PageSpinner', () => ({ PageSpinner: () => <span>loading</span> }));

const item = { id: '1', rawText: '2 sveža paradajza', recipeId: 'recipe', recipeTitle: 'Soup', submittedBy: { id: 'u', username: 'cook' } };

beforeEach(() => {
  jest.clearAllMocks();
  auth.user.isAdmin = true;
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ items: [item], types: [{ id: 'type', name: 'Vegetable' }] }) });
});

it('lets an admin approve a canonical name and optional type and variant', async () => {
  render(<IngredientReviewPage />);
  expect(await screen.findByText('2 sveža paradajza')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('ingredientReviewCanonicalName'), { target: { value: 'Paradajz' } });
  fireEvent.change(screen.getByLabelText('ingredientReviewVariant'), { target: { value: 'Svež' } });
  fireEvent.change(screen.getByLabelText('ingredientReviewType'), { target: { value: 'type' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'ingredientReviewApprove' })); });
  expect(global.fetch).toHaveBeenCalledTimes(2);
  expect(global.fetch).toHaveBeenLastCalledWith('/api/admin/ingredient-review', expect.objectContaining({
    method: 'PATCH',
    body: JSON.stringify({ id: '1', action: 'approve', name: 'Paradajz', variant: 'Svež', typeId: 'type' }),
  }));
  expect(await screen.findByText('ingredientReviewEmpty')).toBeInTheDocument();
});

it('rejects without requiring a name and keeps an entry on failure', async () => {
  jest.mocked(global.fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ items: [item], types: [] }) } as Response)
    .mockResolvedValueOnce({ ok: false, status: 500 } as Response);
  render(<IngredientReviewPage />);
  await screen.findByText('2 sveža paradajza');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'ingredientReviewReject' })); });
  expect(showApiError).toHaveBeenCalled();
  expect(screen.getByText('2 sveža paradajza')).toBeInTheDocument();
});

it('does not request the inbox for a non-admin', () => {
  auth.user.isAdmin = false;
  render(<IngredientReviewPage />);
  expect(global.fetch).not.toHaveBeenCalled();
});
