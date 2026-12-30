import { act, fireEvent, render, screen } from "@testing-library/react";
import { waitFor } from "@testing-library/dom";
import EditRecipePage from "./page";
import { createRecipeType, getRecipe, getRecipeTypes, searchIngredients, updateRecipe } from "@/lib/api";
import { useAuth } from "@/lib/auth";

jest.mock("next/navigation", () => ({
  useParams: () => ({ id: "recipe" }),
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({
  createRecipeType: jest.fn(), getRecipe: jest.fn(), getRecipeTypes: jest.fn(), updateRecipe: jest.fn(), searchIngredients: jest.fn(),
}));
jest.mock("@/lib/auth", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/useTranslation", () => ({ useTranslation: () => ({ t: translate }) }));

function translate(key: string) { return key; }
const showApiError = jest.fn();
const soup = { id: "soup", name: "Soup", color: "#ffffff" };
const pasta = { id: "pasta", name: "Pasta", color: "#000000" };
const recipe = {
  id: "recipe", title: "Test", shortDescription: "Description", description: "",
  ingredients: ["Onion"], steps: ["Cook"], types: [soup], createdBy: "me", media: [], links: [],
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(useAuth).mockReturnValue({
    user: { id: "me", isAdmin: true }, token: "token", isLoggedIn: true, showApiError, showSuccess: jest.fn(),
  } as unknown as ReturnType<typeof useAuth>);
  jest.mocked(getRecipe).mockResolvedValue(recipe as unknown as Awaited<ReturnType<typeof getRecipe>>);
});

it("asks guests to log in instead of loading forever", () => {
  jest.mocked(useAuth).mockReturnValue({
    user: null, token: null, isLoggedIn: false, authLoading: false, showApiError, showSuccess: jest.fn(),
  } as unknown as ReturnType<typeof useAuth>);
  render(<EditRecipePage />);
  expect(screen.getByRole("link", { name: "login" })).toHaveAttribute("href", "/login");
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it("shows and submits existing selected types without fetching the options", async () => {
  jest.mocked(updateRecipe).mockResolvedValue(recipe as unknown as Awaited<ReturnType<typeof updateRecipe>>);
  render(<EditRecipePage />);
  const trigger = await screen.findByLabelText("recipeTypesLabel");
  expect(trigger).toHaveTextContent("Soup");
  expect(getRecipeTypes).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "saveChangesButton" }));
  await waitFor(() => expect(updateRecipe).toHaveBeenCalledWith(
    "recipe", expect.objectContaining({ typeIds: ["soup"] }), "token",
  ));
});

it("warns when the saved recipe's ingredients could not be processed", async () => {
  jest.mocked(updateRecipe).mockResolvedValue({
    ...recipe, ingredientProcessingFailed: true,
  } as unknown as Awaited<ReturnType<typeof updateRecipe>>);
  render(<EditRecipePage />);
  await screen.findByLabelText("recipeTypesLabel");
  fireEvent.click(screen.getByRole("button", { name: "saveChangesButton" }));
  await waitFor(() => expect(showApiError).toHaveBeenCalledWith(
    expect.objectContaining({ message: "ingredientProcessingFailed" }),
  ));
});

it("refreshes on opening, retains selected types, and reports errors", async () => {
  jest.mocked(getRecipeTypes).mockResolvedValueOnce([pasta]).mockRejectedValueOnce(new Error("types failed"));
  render(<EditRecipePage />);
  const trigger = await screen.findByLabelText("recipeTypesLabel");
  fireEvent.click(trigger);
  expect(await screen.findByRole("option", { name: "Pasta" })).toBeInTheDocument();
  expect(screen.getByRole("option", { name: "Soup" })).toHaveAttribute("aria-selected", "true");
  fireEvent.click(trigger);
  fireEvent.click(trigger);
  expect(await screen.findByRole("alert")).toHaveTextContent("types failed");
  expect(showApiError).toHaveBeenCalledTimes(1);
  expect(trigger).toHaveTextContent("Soup");
  expect(getRecipeTypes).toHaveBeenCalledTimes(2);
});

it("does not overwrite a newly created selection with an older response", async () => {
  let resolveTypes!: (types: typeof soup[]) => void;
  jest.mocked(getRecipeTypes).mockReturnValue(new Promise((resolve) => { resolveTypes = resolve; }));
  jest.mocked(createRecipeType).mockResolvedValue(pasta);
  render(<EditRecipePage />);
  const trigger = await screen.findByLabelText("recipeTypesLabel");
  fireEvent.click(trigger);
  fireEvent.change(screen.getByLabelText("recipeTypeNameLabel"), { target: { value: "Pasta" } });
  fireEvent.click(screen.getByRole("button", { name: "addRecipeTypeButton" }));
  await waitFor(() => expect(trigger).toHaveTextContent("Pasta"));
  await act(async () => { resolveTypes([soup]); });
  expect(trigger).toHaveTextContent("Pasta");
  expect(screen.getByRole("option", { name: "Pasta" })).toHaveAttribute("aria-selected", "true");
});

it("preserves ingredient rows and colon formatting when completing and saving", async () => {
  jest.mocked(getRecipe).mockResolvedValue({
    ...recipe, ingredients: ["bra: 200 g", "1,5 kg krompira", "free text"],
  } as unknown as Awaited<ReturnType<typeof getRecipe>>);
  jest.mocked(searchIngredients).mockResolvedValue([{ id: "1", name: "brašno" }]);
  jest.mocked(updateRecipe).mockResolvedValue(recipe as unknown as Awaited<ReturnType<typeof updateRecipe>>);
  render(<EditRecipePage />);
  const input = (await screen.findAllByRole("combobox", { name: "addRecipeIngredientLabel" }))[0];
  fireEvent.focus(input);
  fireEvent.click(await screen.findByRole("option", { name: "brašno" }));
  expect(input).toHaveValue("brašno: 200 g");
  fireEvent.click(screen.getByRole("button", { name: "saveChangesButton" }));
  await waitFor(() => expect(updateRecipe).toHaveBeenCalledWith("recipe", expect.objectContaining({
    ingredients: ["brašno: 200 g", "1,5 kg krompira", "free text"],
  }), "token"));
});

it("adds and removes ingredient rows without splitting decimal quantities", async () => {
  jest.mocked(updateRecipe).mockResolvedValue(recipe as unknown as Awaited<ReturnType<typeof updateRecipe>>);
  render(<EditRecipePage />);
  const first = (await screen.findAllByRole("combobox", { name: "addRecipeIngredientLabel" }))[0];
  fireEvent.keyDown(first, { key: "Enter" });
  const rows = screen.getAllByRole("combobox", { name: "addRecipeIngredientLabel" });
  expect(rows).toHaveLength(2);
  expect(rows[1]).toHaveFocus();
  fireEvent.change(rows[1], { target: { value: "1,5 kg flour" } });
  fireEvent.click(screen.getAllByRole("button", { name: "addRecipeRemoveItem" })[0]);
  fireEvent.click(screen.getByRole("button", { name: "saveChangesButton" }));
  await waitFor(() => expect(updateRecipe).toHaveBeenCalledWith(
    "recipe", expect.objectContaining({ ingredients: ["1,5 kg flour"] }), "token",
  ));
});
