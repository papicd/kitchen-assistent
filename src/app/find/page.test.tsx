import { act, fireEvent, render, screen } from "@testing-library/react";
import { waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import FindPage from "./page";
import { getRecipeCollections, getRecipeTypes, getSavedRecipes, searchIngredients, searchRecipes } from "@/lib/api";
import { useAuth } from "@/lib/auth";

jest.mock("@/lib/api", () => ({
  addRecipeToCollection: jest.fn(), getRecipeCollections: jest.fn(), getRecipeTypes: jest.fn(),
  getSavedRecipes: jest.fn(), searchIngredients: jest.fn(), searchRecipes: jest.fn(), toggleSaveRecipe: jest.fn(),
}));
jest.mock("@/lib/auth", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/useTranslation", () => ({
  useTranslation: () => ({ t: translate }),
}));

function translate(key: string, values?: Record<string, string | number>) {
  return values?.name ? `${key} ${values.name}` : key;
}

describe("find dish pantry", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useAuth).mockReturnValue({
      token: "token", isLoggedIn: true, showApiError: jest.fn(), showSuccess: jest.fn(),
    } as unknown as ReturnType<typeof useAuth>);
    jest.mocked(getRecipeTypes).mockResolvedValue([]);
    jest.mocked(getRecipeCollections).mockResolvedValue([]);
    jest.mocked(getSavedRecipes).mockResolvedValue([]);
    jest.mocked(searchRecipes).mockResolvedValue([]);
    jest.mocked(searchIngredients).mockResolvedValue([{ id: "1", name: "Crni luk" }]);
  });

  it("suggests ingredients after two characters and searches with complete names", async () => {
    const user = userEvent.setup();
    render(<FindPage />);
    const input = screen.getByRole("combobox", { name: "pantryAddIngredient" });
    await user.type(input, "c");
    expect(searchIngredients).not.toHaveBeenCalled();
    await user.type(input, "r");
    expect(await screen.findByRole("option", { name: /Crni luk/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Crni luk" }));
    await waitFor(() => expect(searchRecipes).toHaveBeenCalledWith("", "token", [], ["Crni luk"]));
    expect(screen.getByRole("button", { name: "pantryRemove Crni luk" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "pantryRemove Crni luk" }));
    expect(screen.getByText("pantryStart")).toBeInTheDocument();
  });

  it("allows keyboard selection and custom ingredients", async () => {
    const user = userEvent.setup();
    render(<FindPage />);
    const input = screen.getByRole("combobox");
    await user.type(input, "cr");
    await screen.findByRole("option");
    await user.keyboard("{ArrowDown}{Enter}");
    expect(screen.getByRole("button", { name: "pantryRemove Crni luk" })).toBeInTheDocument();
    await user.type(input, "maslinovo ulje{Enter}");
    await waitFor(() => expect(searchRecipes).toHaveBeenLastCalledWith("", "token", [], ["Crni luk", "maslinovo ulje"]));
  });

  it("ignores stale autocomplete responses and reports unavailable suggestions", async () => {
    let resolveFirst!: (value: { id: string; name: string }[]) => void;
    jest.mocked(searchIngredients)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockRejectedValueOnce(new Error("offline"));
    render(<FindPage />);
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "cr" } });
    await waitFor(() => expect(searchIngredients).toHaveBeenCalledWith("cr"));
    fireEvent.change(input, { target: { value: "crn" } });
    await screen.findByRole("alert");
    resolveFirst([{ id: "1", name: "Crni luk" }]);
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(screen.getByText("pantrySuggestionsError")).toBeInTheDocument();
  });

  it("cancels the debounce when closed and reloads the same query when reopened", async () => {
    jest.useFakeTimers();
    try {
      render(<FindPage />);
      const input = screen.getByRole("combobox");
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: "cr" } });
      fireEvent.blur(input);
      await act(async () => { jest.advanceTimersByTime(300); });
      expect(searchIngredients).not.toHaveBeenCalled();
      fireEvent.focus(input);
      await act(async () => { jest.advanceTimersByTime(250); });
      expect(searchIngredients).toHaveBeenCalledTimes(1);
      expect(searchIngredients).toHaveBeenCalledWith("cr");
      expect(screen.getByRole("option", { name: /Crni luk/ })).toBeInTheDocument();

      fireEvent.keyDown(input, { key: "Escape" });
      expect(input).toHaveAttribute("aria-expanded", "false");
      fireEvent.keyDown(input, { key: "ArrowDown" });
      expect(input).toHaveAttribute("aria-expanded", "true");
      expect(screen.queryByRole("option")).not.toBeInTheDocument();
      await act(async () => { jest.advanceTimersByTime(250); });
      expect(searchIngredients).toHaveBeenCalledTimes(2);
      expect(screen.getByRole("option", { name: /Crni luk/ })).toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  it("ignores an in-flight response after closing and reopens without stale options", async () => {
    let resolveFirst!: (items: { id: string; name: string }[]) => void;
    jest.mocked(searchIngredients)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce([{ id: "2", name: "Fresh" }]);
    render(<FindPage />);
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "cr" } });
    await waitFor(() => expect(searchIngredients).toHaveBeenCalledTimes(1));
    fireEvent.blur(input);
    await act(async () => resolveFirst([{ id: "1", name: "Stale" }]));
    fireEvent.focus(input);
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(await screen.findByRole("option", { name: /Fresh/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Stale/ })).not.toBeInTheDocument();
  });

  it("allows guests to find recipes by ingredient", async () => {
    jest.mocked(useAuth).mockReturnValue({
      token: null, isLoggedIn: false, showApiError: jest.fn(), showSuccess: jest.fn(),
    } as unknown as ReturnType<typeof useAuth>);
    const user = userEvent.setup();
    render(<FindPage />);
    await user.type(screen.getByRole("combobox"), "cr");
    await user.click(await screen.findByRole("button", { name: "Crni luk" }));
    await waitFor(() => expect(searchRecipes).toHaveBeenCalledWith("", null, [], ["Crni luk"]));
  });
});
