import { act, fireEvent, render, screen } from "@testing-library/react";
import { waitFor } from "@testing-library/dom";
import AddRecipePage from "./page";
import { getRecipeTypes, searchIngredients } from "@/lib/api";
import { useAuth } from "@/lib/auth";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/lib/api", () => ({ createRecipe: jest.fn(), getRecipeTypes: jest.fn(), searchIngredients: jest.fn() }));
jest.mock("@/lib/auth", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/useTranslation", () => ({ useTranslation: () => ({ t: translate }) }));

function translate(key: string) { return key; }
const showApiError = jest.fn();
const soup = { id: "soup", name: "Soup", color: "#ffffff" };
const pasta = { id: "pasta", name: "Pasta", color: "#000000" };

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(useAuth).mockReturnValue({
    token: "token", isLoggedIn: true, showApiError, showSuccess: jest.fn(),
  } as unknown as ReturnType<typeof useAuth>);
});

it("loads on every opening and keeps selected types when refreshed options omit them", async () => {
  jest.mocked(getRecipeTypes).mockResolvedValueOnce([soup]).mockResolvedValueOnce([pasta]);
  render(<AddRecipePage />);
  expect(getRecipeTypes).not.toHaveBeenCalled();
  const trigger = screen.getByLabelText("recipeTypesLabel");
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByRole("option", { name: "Soup" }));
  fireEvent.click(trigger);
  fireEvent.click(trigger);
  expect(await screen.findByRole("option", { name: "Pasta" })).toBeInTheDocument();
  expect(screen.getByRole("option", { name: "Soup" })).toHaveAttribute("aria-selected", "true");
  expect(getRecipeTypes).toHaveBeenCalledTimes(2);
});

it("ignores older responses and reports the latest failure with a retry on reopening", async () => {
  let resolveFirst!: (types: typeof soup[]) => void;
  jest.mocked(getRecipeTypes)
    .mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve; }))
    .mockRejectedValueOnce(new Error("types failed"))
    .mockResolvedValueOnce([pasta]);
  render(<AddRecipePage />);
  const trigger = screen.getByLabelText("recipeTypesLabel");
  fireEvent.click(trigger);
  fireEvent.click(trigger);
  fireEvent.click(trigger);
  expect(await screen.findByRole("alert")).toHaveTextContent("types failed");
  await act(async () => { resolveFirst([soup]); });
  expect(screen.queryByRole("option", { name: "Soup" })).not.toBeInTheDocument();
  expect(showApiError).toHaveBeenCalledTimes(1);
  fireEvent.click(trigger);
  fireEvent.click(trigger);
  expect(await screen.findByRole("option", { name: "Pasta" })).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
});

it("ignores failures after unmounting", async () => {
  let rejectRequest!: (error: Error) => void;
  jest.mocked(getRecipeTypes).mockReturnValue(new Promise((_, reject) => { rejectRequest = reject; }));
  const { unmount } = render(<AddRecipePage />);
  fireEvent.click(screen.getByLabelText("recipeTypesLabel"));
  unmount();
  await act(async () => { rejectRequest(new Error("late failure")); });
  expect(showApiError).not.toHaveBeenCalled();
});

it("completes an ingredient without inserting a row on selection", async () => {
  jest.mocked(searchIngredients).mockResolvedValue([{ id: "1", name: "brašno" }]);
  render(<AddRecipePage />);
  const input = screen.getByRole("combobox", { name: "addRecipeIngredientLabel" });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "200 g bra" } });
  await screen.findByRole("option", { name: "brašno" });
  fireEvent.keyDown(input, { key: "ArrowDown" });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(input).toHaveValue("200 g brašno");
  expect(screen.getAllByRole("combobox", { name: "addRecipeIngredientLabel" })).toHaveLength(1);
});
