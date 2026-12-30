import { render, screen } from "@testing-library/react";
import { waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import MealPlannerPage from "./page";
import { getRecipeCollections, getSavedRecipes } from "@/lib/api";
import { useAuth } from "@/lib/auth";

jest.mock("@/lib/api", () => ({ getRecipeCollections: jest.fn(), getSavedRecipes: jest.fn() }));
jest.mock("@/lib/auth", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/useTranslation", () => ({ useTranslation: () => ({ t: translate, language: "en" }) }));

function translate(key: string) { return key; }
const showApiError = jest.fn();
const showSuccess = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
});

it("loads collections on opening the filter, not when loading the planner", async () => {
  jest.mocked(useAuth).mockReturnValue({
    user: { id: "me" }, token: "token", isLoggedIn: true, showApiError, showSuccess,
  } as unknown as ReturnType<typeof useAuth>);
  jest.mocked(getSavedRecipes).mockResolvedValue([]);
  jest.mocked(getRecipeCollections).mockResolvedValue([{ id: "1", name: "Dinners", recipeIds: [] }]);
  const user = userEvent.setup();
  render(<MealPlannerPage />);
  await waitFor(() => expect(getSavedRecipes).toHaveBeenCalledWith("token"));
  const filter = await screen.findByRole("combobox", { name: "mealPlannerCollectionFilter" });
  expect(getRecipeCollections).not.toHaveBeenCalled();
  await user.click(filter);
  expect(await screen.findByRole("option", { name: "Dinners" })).toBeInTheDocument();
  await user.click(screen.getByRole("option", { name: "Dinners" }));
  expect(filter).toHaveTextContent("Dinners");
  await user.click(filter);
  await waitFor(() => expect(getRecipeCollections).toHaveBeenCalledTimes(2));
});

it("reports collection loading errors and retries on reopening", async () => {
  const error = new Error("offline");
  jest.mocked(useAuth).mockReturnValue({
    user: { id: "me" }, token: "token", isLoggedIn: true, showApiError, showSuccess,
  } as unknown as ReturnType<typeof useAuth>);
  jest.mocked(getSavedRecipes).mockResolvedValue([]);
  jest.mocked(getRecipeCollections).mockRejectedValueOnce(error).mockResolvedValueOnce([]);
  const user = userEvent.setup();
  render(<MealPlannerPage />);
  const filter = await screen.findByRole("combobox", { name: "mealPlannerCollectionFilter" });
  await user.click(filter);
  await waitFor(() => expect(showApiError).toHaveBeenCalledWith(error, "cannotLoadRecipe"));
  await user.click(filter);
  await user.click(filter);
  await waitFor(() => expect(getRecipeCollections).toHaveBeenCalledTimes(2));
});
