import type { ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { AuthProvider, useAuth } from './auth';

function TestConsumer() {
  const { isLoggedIn, saveAuth, logout, language, setLanguage } = useAuth();

  return (
    <div>
      <span data-testid="isLoggedIn">{String(isLoggedIn)}</span>
      <span data-testid="language">{language}</span>
      <button
        type="button"
        onClick={() =>
          saveAuth({
            token: 'token-123',
            user: {
              id: '1',
              firstName: 'Ana',
              lastName: 'Admin',
              username: 'ana',
              email: 'ana@example.com',
              isAdmin: true,
              isRecommended: false,
            },
          })
        }
      >
        save
      </button>
      <button type="button" onClick={logout}>logout</button>
      <button type="button" onClick={() => setLanguage('en')}>lang-en</button>
    </div>
  );
}

function renderWithProvider(ui: ReactNode) {
  return render(<AuthProvider>{ui}</AuthProvider>);
}

function createJwt(expSeconds: number) {
  const payload = btoa(JSON.stringify({ exp: expSeconds }));
  return `header.${payload}.signature`;
}

describe('AuthProvider + useAuth', () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
  });

  it('throws if useAuth is used outside provider', () => {
    expect(() => render(<TestConsumer />)).toThrow('useAuth must be used within AuthProvider');
  });

  it('saves auth to localStorage and marks user as logged in', () => {
    renderWithProvider(<TestConsumer />);

    expect(screen.getByTestId('isLoggedIn').textContent).toContain('false');
    fireEvent.click(screen.getByRole('button', { name: 'save' }));

    expect(screen.getByTestId('isLoggedIn').textContent).toContain('true');
    expect(localStorage.getItem('authToken')).toBe('token-123');
    expect(localStorage.getItem('authUser')).toContain('ana@example.com');
  });

  it('logs out and clears localStorage', () => {
    renderWithProvider(<TestConsumer />);

    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    fireEvent.click(screen.getByRole('button', { name: 'logout' }));

    expect(screen.getByTestId('isLoggedIn').textContent).toContain('false');
    expect(localStorage.getItem('authToken')).toBeNull();
    expect(localStorage.getItem('authUser')).toBeNull();
  });

  it('changes language and persists it', () => {
    renderWithProvider(<TestConsumer />);

    expect(screen.getByTestId('language').textContent).toContain('sr');
    fireEvent.click(screen.getByRole('button', { name: 'lang-en' }));

    expect(screen.getByTestId('language').textContent).toContain('en');
    expect(localStorage.getItem('language')).toBe('en');
  });

  it('auto-logs out on expired token from storage', () => {
    const expired = createJwt(Math.floor(Date.now() / 1000) - 60);
    localStorage.setItem('authToken', expired);
    localStorage.setItem(
      'authUser',
      JSON.stringify({
        id: '1',
        firstName: 'Ana',
        lastName: 'Admin',
        username: 'ana',
        email: 'ana@example.com',
        isAdmin: true,
        isRecommended: false,
      }),
    );

    renderWithProvider(<TestConsumer />);

    expect(screen.getByTestId('isLoggedIn').textContent).toContain('false');
    expect(screen.getByText(/token/i)).toBeTruthy();
  });

  it('handles auth:expired event and logs out user', () => {
    renderWithProvider(<TestConsumer />);
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    expect(screen.getByTestId('isLoggedIn').textContent).toContain('true');

    act(() => {
      window.dispatchEvent(new Event('auth:expired'));
    });

    expect(screen.getByTestId('isLoggedIn').textContent).toContain('false');
  });
});



