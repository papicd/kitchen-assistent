import { renderHook } from '@testing-library/react';
import { useTranslation } from './useTranslation';

const useAuthMock = jest.fn();

jest.mock('./auth', () => ({
  useAuth: () => useAuthMock(),
}));

describe('useTranslation', () => {
  beforeEach(() => {
    useAuthMock.mockReset();
  });

  it('returns English translation when language is en', () => {
    useAuthMock.mockReturnValue({ language: 'en' });

    const { result } = renderHook(() => useTranslation());
    expect(result.current.t('login')).toBe('Login');
  });

  it('returns Serbian translation when language is sr', () => {
    useAuthMock.mockReturnValue({ language: 'sr' });

    const { result } = renderHook(() => useTranslation());
    expect(result.current.t('login')).toBe('Prijava');
  });

  it('replaces interpolation params', () => {
    useAuthMock.mockReturnValue({ language: 'en' });

    const { result } = renderHook(() => useTranslation());
    expect(result.current.t('adminUsersFound', { count: 4 })).toBe('Users found: 4');
  });

  it('falls back to key when translation does not exist', () => {
    useAuthMock.mockReturnValue({ language: 'en' });

    const { result } = renderHook(() => useTranslation());
    expect(result.current.t('missing.translation.key')).toBe('missing.translation.key');
  });
});

