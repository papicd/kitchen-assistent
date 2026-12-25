import { fireEvent, render, screen } from "@testing-library/react";
import { waitFor } from "@testing-library/dom";
import RecipeDetailsPage from "./page";
import { addRecipeComment, addRecipeToCollection, getRecipe, getRecipeCollections, getSavedRecipes, rateRecipe } from "@/lib/api";
import { useAuth } from "@/lib/auth";

jest.mock("next/navigation", () => ({
  useParams: () => ({ id: "507f1f77bcf86cd799439012" }),
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({
  addRecipeToCollection: jest.fn(), addRecipeComment: jest.fn(), deleteRecipe: jest.fn(),
  getRecipeCollections: jest.fn(), getRecipe: jest.fn(), getSavedRecipes: jest.fn(),
  rateRecipe: jest.fn(), toggleSaveRecipe: jest.fn(),
}));
jest.mock("@/lib/auth", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/useTranslation", () => ({ useTranslation: () => ({ t: translate, language: "en" }) }));

function translate(key: string) { return key; }

const author = {
  id: "507f1f77bcf86cd799439011", firstName: "Ana", lastName: "Cook", username: "ana",
  email: "ana@example.test", isAdmin: false, isRecommended: false,
};
const recipe = {
  id: "507f1f77bcf86cd799439012", title: "Test recipe", shortDescription: "Description",
  description: "Details", ingredients: ["Crni luk"], steps: ["Cook"], preparationTime: "",
  servings: "", averageRating: 4, ratingsCount: 2, types: [], postedByRecommendedUser: false,
  author, createdBy: author.id, currentUserRating: null,
  comments: [{ id: "comment-1", text: "Delicious!", createdAt: "2026-01-01T10:00:00Z", isRecipeOwner: true, author }],
};
const showApiError = jest.fn();
const showSuccess = jest.fn();

describe("public recipe details", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getRecipe).mockResolvedValue(recipe);
    jest.mocked(getSavedRecipes).mockResolvedValue([]);
    jest.mocked(getRecipeCollections).mockResolvedValue([]);
  });

  it("shows guests recipe, ratings and comments with login and registration prompts", async () => {
    jest.mocked(useAuth).mockReturnValue({
      token: null, user: null, isLoggedIn: false, showApiError, showSuccess,
    } as unknown as ReturnType<typeof useAuth>);
    render(<RecipeDetailsPage />);
    expect(await screen.findByRole("heading", { name: "Test recipe" })).toBeInTheDocument();
    expect(getRecipe).toHaveBeenCalledWith(recipe.id, null);
    expect(screen.getByText("Crni luk")).toBeInTheDocument();
    expect(screen.getByText("Delicious!")).toBeInTheDocument();
    expect(screen.getByText("ratingsSummary")).toBeInTheDocument();
    expect(screen.getByText(/loginToRate/)).toBeInTheDocument();
    expect(screen.getByText(/loginToComment/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "login" })[0]).toHaveAttribute("href", "/login");
    expect(screen.getAllByRole("link", { name: "register" })[0]).toHaveAttribute("href", "/signup");
    expect(screen.queryByRole("textbox", { name: "addComment" })).not.toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: "rateWithStars" })).toHaveLength(0);
    expect(rateRecipe).not.toHaveBeenCalled();
    expect(addRecipeComment).not.toHaveBeenCalled();
  });

  it("allows a signed-in non-author to rate and comment", async () => {
    jest.mocked(useAuth).mockReturnValue({
      token: "token", user: { id: "507f1f77bcf86cd799439013", isAdmin: false },
      isLoggedIn: true, showApiError, showSuccess,
    } as unknown as ReturnType<typeof useAuth>);
    jest.mocked(rateRecipe).mockResolvedValue(recipe);
    jest.mocked(addRecipeComment).mockResolvedValue(recipe);
    render(<RecipeDetailsPage />);
    await screen.findByRole("heading", { name: "Test recipe" });
    fireEvent.click(screen.getAllByRole("button", { name: "rateWithStars" })[3]);
    fireEvent.change(screen.getByRole("textbox", { name: "addComment" }), { target: { value: "Tasty" } });
    fireEvent.click(screen.getByRole("button", { name: "publishComment" }));
    expect(rateRecipe).toHaveBeenCalledWith(recipe.id, 4, "token");
    expect(addRecipeComment).toHaveBeenCalledWith(recipe.id, "Tasty", "token");
    await waitFor(() => expect(showSuccess).toHaveBeenCalledTimes(2));
  });

  it("keeps authors from rating their own recipes", async () => {
    jest.mocked(useAuth).mockReturnValue({
      token: "token", user: author, isLoggedIn: true, showApiError, showSuccess,
    } as unknown as ReturnType<typeof useAuth>);
    render(<RecipeDetailsPage />);
    await screen.findByRole("heading", { name: "Test recipe" });
    expect(screen.queryAllByRole("button", { name: "rateWithStars" })).toHaveLength(0);
    expect(screen.getByText("authorCannotRate")).toBeInTheDocument();
  });

  it("adds a recipe when a collection is selected and updates its saved state", async () => {
    jest.mocked(useAuth).mockReturnValue({
      token: "token", user: author, isLoggedIn: true, showApiError, showSuccess,
    } as unknown as ReturnType<typeof useAuth>);
    const collection = { id: "collection-1", name: "Dinner", recipeIds: [] };
    jest.mocked(getRecipeCollections).mockResolvedValue([collection]);
    jest.mocked(addRecipeToCollection).mockResolvedValue({ ...collection, recipeIds: [recipe.id] });
    render(<RecipeDetailsPage />);
    const select = await screen.findByRole("combobox", { name: "chooseCollection" });
    await waitFor(() => expect(select).toBeEnabled());
    expect(getRecipeCollections).not.toHaveBeenCalled();
    fireEvent.click(select);
    fireEvent.click(await screen.findByRole("option", { name: "Dinner" }));
    await waitFor(() => expect(select).toHaveTextContent("Dinner"));
    expect(addRecipeToCollection).toHaveBeenCalledWith(collection.id, recipe.id, "token");
    expect(screen.getByRole("button", { name: "saved" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "addToCollection" })).not.toBeInTheDocument();
    fireEvent.click(select);
    await waitFor(() => expect(getRecipeCollections).toHaveBeenCalledTimes(2));
  });
});
