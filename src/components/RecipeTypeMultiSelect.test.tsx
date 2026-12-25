import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RecipeTypeMultiSelect } from './RecipeTypeMultiSelect';

const options = [
  { id: 'a', name: 'Soup', color: '#ffffff' },
  { id: 'b', name: 'Pasta', color: '#111111' },
  { id: 'c', name: 'Dessert', color: '#ff0000' },
];

function renderSubject(selectedIds: string[] = [], onChangeAction = jest.fn()) {
  return {
    onChangeAction,
    ...render(
      <RecipeTypeMultiSelect
        options={options}
        selectedIds={selectedIds}
        onChangeAction={onChangeAction}
        placeholder="Select types"
        selectedCountLabelAction={(count) => `${count} selected`}
        selectAllLabel="Select all"
        clearLabel="Clear"
        emptyLabel="No types"
      />,
    ),
  };
}

describe('RecipeTypeMultiSelect', () => {
  it('renders placeholder when nothing is selected', () => {
    renderSubject();
    expect(screen.getByText('Select types')).toBeTruthy();
  });

  it('opens and closes dropdown', () => {
    renderSubject();

    const trigger = screen.getByRole('button', { name: /Select types/i });
    fireEvent.click(trigger);
    expect(screen.getByRole('listbox')).toBeTruthy();

    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('calls onChangeAction when toggling an option', () => {
    const { onChangeAction } = renderSubject(['a']);

    fireEvent.click(screen.getByRole('button', { name: /Soup/i }));
    fireEvent.click(screen.getByRole('option', { name: /Pasta/i }));

    expect(onChangeAction).toHaveBeenCalledWith(['a', 'b']);
  });

  it('selects all options', () => {
    const { onChangeAction } = renderSubject([]);

    fireEvent.click(screen.getByRole('button', { name: /Select types/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));

    expect(onChangeAction).toHaveBeenCalledWith(['a', 'b', 'c']);
  });

  it('clears selected options', () => {
    const { onChangeAction } = renderSubject(['a', 'b']);

    fireEvent.click(screen.getByRole('button', { name: /Soup/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    expect(onChangeAction).toHaveBeenCalledWith([]);
  });

  it('calls onOpen on each pointer or keyboard opening, but not closing', async () => {
    const onOpen = jest.fn();
    const user = userEvent.setup();
    render(
      <RecipeTypeMultiSelect
        options={options}
        selectedIds={[]}
        onChangeAction={jest.fn()}
        onOpen={onOpen}
        placeholder="Select types"
        selectedCountLabelAction={(count) => `${count} selected`}
        selectAllLabel="Select all"
        clearLabel="Clear"
        emptyLabel="No types"
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Select types' });
    await user.click(trigger);
    expect(onOpen).toHaveBeenCalledTimes(1);
    await user.click(trigger);
    expect(onOpen).toHaveBeenCalledTimes(1);
    await user.keyboard('{Enter}');
    expect(onOpen).toHaveBeenCalledTimes(2);
    fireEvent.mouseDown(document.body);
    await user.keyboard(' ');
    expect(onOpen).toHaveBeenCalledTimes(3);
  });
});
