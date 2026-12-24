import { render, screen } from '@testing-library/react';
import { Toast } from './Toast';

describe('Toast', () => {
  it('renders title and message with status role', () => {
    render(<Toast title="Done" message="Saved successfully" variant="success" />);

    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.getByText('Done')).toBeTruthy();
    expect(screen.getByText('Saved successfully')).toBeTruthy();
  });

  it('defaults to info variant', () => {
    render(<Toast title="Info" message="Default variant" />);
    expect(screen.getByRole('status').getAttribute('aria-live')).toBe('polite');
  });
});

