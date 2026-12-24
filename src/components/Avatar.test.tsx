import { render, screen } from '@testing-library/react';
import { Avatar } from './Avatar';

describe('Avatar', () => {
  it('renders image when avatarUrl exists', () => {
    render(
      <Avatar
        name="John Doe"
        avatarUrl="https://example.com/a.jpg"
        className="avatar"
        imageClassName="img"
      />,
    );

    const image = screen.getByRole('img', { name: 'John Doe' });
    expect(image.getAttribute('src')).toBe('https://example.com/a.jpg');
    expect(image.getAttribute('loading')).toBe('lazy');
  });

  it('renders initials fallback for full name', () => {
    render(<Avatar name="John Doe" className="avatar" />);
    expect(screen.getByText('JD')).toBeTruthy();
  });

  it('renders U fallback for empty name', () => {
    render(<Avatar name="   " className="avatar" />);
    expect(screen.getByText('U')).toBeTruthy();
  });

  it('uses provided fallbackText before computed initials', () => {
    render(<Avatar name="John Doe" className="avatar" fallbackText="XX" />);
    expect(screen.getByText('XX')).toBeTruthy();
  });
});

