import { render, screen } from '@testing-library/react';
import NotificationsPage from './page';
import { getNotifications } from '../../lib/api';

jest.mock('../../lib/api', () => ({ getNotifications: jest.fn(), markNotificationRead: jest.fn(), markAllNotificationsRead: jest.fn() }));
jest.mock('../../lib/auth', () => {
  const auth = { token: 'token', isLoggedIn: true, showApiError: jest.fn(), showSuccess: jest.fn() };
  return { useAuth: () => auth };
});
jest.mock('../../lib/useTranslation', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});
jest.mock('../../components/Avatar', () => ({ Avatar: () => null }));
jest.mock('../../components/PageSpinner', () => ({ PageSpinner: () => null }));

it('displays ingredient review notifications with a link to the admin inbox', async () => {
  jest.mocked(getNotifications).mockResolvedValue({
    unreadCount: 1,
    items: [{
      id: 'notice', type: 'ingredient_review', createdAt: '2024-01-01T00:00:00Z', isRead: false,
      actor: { id: 'actor', username: 'cook', firstName: '', lastName: '', email: '', isAdmin: false, isRecommended: false },
      recipe: { id: 'recipe', title: 'Soup' },
    }],
  });
  render(<NotificationsPage />);
  expect(await screen.findByText('notificationIngredientReviewTitle')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'ingredientReviewTitle' })).toHaveAttribute('href', '/admin/ingredients');
});
