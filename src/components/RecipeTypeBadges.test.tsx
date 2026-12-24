import { render, screen } from '@testing-library/react';
import { RecipeTypeBadges } from './RecipeTypeBadges';

const types = [
  { id: '1', name: 'Soup', color: '#ffffff' },
  { id: '2', name: 'Spicy', color: '#111111' },
  { id: '3', name: 'Dessert', color: '#ffcc00' },
];

describe('RecipeTypeBadges', () => {
  it('returns no badges for empty types', () => {
    const { container } = render(<RecipeTypeBadges types={[]} />);
    expect(container.innerHTML).toBe('');
  });

  it('renders all badges without maxVisible', () => {
    render(<RecipeTypeBadges types={types} />);
    expect(screen.getByText('Soup')).toBeTruthy();
    expect(screen.getByText('Spicy')).toBeTruthy();
    expect(screen.getByText('Dessert')).toBeTruthy();
  });

  it('limits badges by maxVisible', () => {
    render(<RecipeTypeBadges types={types} maxVisible={2} />);
    expect(screen.getByText('Soup')).toBeTruthy();
    expect(screen.getByText('Spicy')).toBeTruthy();
    expect(screen.queryByText('Dessert')).toBeNull();
  });

  it('applies contrast text color based on badge color', () => {
    render(<RecipeTypeBadges types={types.slice(0, 2)} />);

    const light = screen.getByText('Soup');
    const dark = screen.getByText('Spicy');

    expect((light as HTMLElement).style.color).toBe('rgb(31, 41, 55)');
    expect((dark as HTMLElement).style.color).toBe('rgb(255, 255, 255)');
  });
});

