import { fireEvent, render, screen } from '@testing-library/react';
import { StarRating } from './StarRating';

jest.mock('../lib/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string, replacements?: Record<string, string | number>) => {
      if (key === 'ratingsSummary') {
        return `${replacements?.average} / 5 · ${replacements?.count} ratings`;
      }
      if (key === 'rateWithStars') {
        return `Rate with ${replacements?.value} stars`;
      }
      if (key === 'noRatings') {
        return 'No ratings yet';
      }
      return key;
    },
  }),
}));

describe('StarRating', () => {
  it('renders summary with ratings', () => {
    render(<StarRating averageRating={4.2} ratingsCount={10} />);
    expect(screen.getByText('4.2 / 5 · 10 ratings')).toBeTruthy();
  });

  it('renders no ratings text when count is zero', () => {
    render(<StarRating averageRating={0} ratingsCount={0} />);
    expect(screen.getByText('No ratings yet')).toBeTruthy();
  });

  it('calls onRate in interactive mode', () => {
    const onRate = jest.fn();
    render(
      <StarRating
        averageRating={4.2}
        ratingsCount={10}
        interactive
        onRate={onRate}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Rate with 4 stars' }));
    expect(onRate).toHaveBeenCalledWith(4);
  });

  it('disables rating buttons when disabled', () => {
    render(
      <StarRating
        averageRating={4.2}
        ratingsCount={10}
        interactive
        disabled
      />,
    );

    const first = screen.getByRole('button', { name: 'Rate with 1 stars' });
    expect((first as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows helper text when provided', () => {
    render(
      <StarRating
        averageRating={4.2}
        ratingsCount={10}
        helperText="Click stars"
      />,
    );

    expect(screen.getByText('Click stars')).toBeTruthy();
  });
});

