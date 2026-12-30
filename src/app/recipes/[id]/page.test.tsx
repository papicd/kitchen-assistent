import { fireEvent, render, screen } from "@testing-library/react";
import { waitFor, within } from "@testing-library/dom";
import RecipeDetailsPage from "./page";
import { addRecipeComment, addRecipeToCollection, deleteRecipeComment, getRecipe, getRecipeCollections, getSavedRecipes, rateRecipe, updateRecipeComment } from "@/lib/api";
import { useAuth } from "@/lib/auth";

jest.mock("next/navigation", () => ({
  useParams: () => ({ id: "507f1f77bcf86cd799439012" }),
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({
  addRecipeToCollection: jest.fn(), addRecipeComment: jest.fn(), deleteRecipe: jest.fn(),
  getRecipeCollections: jest.fn(), getRecipe: jest.fn(), getSavedRecipes: jest.fn(),
  rateRecipe: jest.fn(), toggleSaveRecipe: jest.fn(),
  deleteRecipeComment: jest.fn(), updateRecipeComment: jest.fn(),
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

  it("waits for the saved session, so the recipe is requested only once", async () => {
    const restoring = { token: null, user: null, isLoggedIn: false, authLoading: true, showApiError, showSuccess };
    jest.mocked(useAuth).mockReturnValue(restoring as unknown as ReturnType<typeof useAuth>);
    const { rerender } = render(<RecipeDetailsPage />);
    expect(getRecipe).not.toHaveBeenCalled();
    jest.mocked(useAuth).mockReturnValue({
      ...restoring, token: "token", user: author, isLoggedIn: true, authLoading: false,
    } as unknown as ReturnType<typeof useAuth>);
    rerender(<RecipeDetailsPage />);
    await screen.findByRole("heading", { name: "Test recipe" });
    expect(getRecipe).toHaveBeenCalledTimes(1);
    expect(getRecipe).toHaveBeenCalledWith(recipe.id, "token");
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

  describe("comment actions", () => {
    const commenter = { ...author, id: "507f1f77bcf86cd799439013", username: "mila" };
    const other = { ...author, id: "507f1f77bcf86cd799439014", username: "petar" };
    const [ownerComment] = recipe.comments;
    const comment = { id: "comment-2", text: "Too salty", createdAt: "2026-01-02T10:00:00Z", isRecipeOwner: false, author: commenter };
    const discussed = { ...recipe, comments: [ownerComment, comment] };

    async function renderAs(user: typeof author | null) {
      jest.mocked(useAuth).mockReturnValue({
        token: user ? "token" : null, user, isLoggedIn: Boolean(user), showApiError, showSuccess,
      } as unknown as ReturnType<typeof useAuth>);
      render(<RecipeDetailsPage />);
      return within((await screen.findByText("Too salty")).closest("article")!);
    }

    beforeEach(() => {
      jest.mocked(getRecipe).mockResolvedValue(discussed);
    });

    it.each([
      { who: "guests", user: null, edit: [], remove: [] },
      { who: "the comment author", user: commenter, edit: ["Too salty"], remove: ["Too salty"] },
      { who: "the recipe author", user: author, edit: ["Delicious!"], remove: ["Delicious!"] },
      { who: "other users", user: other, edit: [], remove: [] },
      { who: "admins", user: { ...other, isAdmin: true }, edit: [], remove: ["Delicious!", "Too salty"] },
    ])("offers the allowed actions to $who", async ({ user, edit, remove }) => {
      await renderAs(user);
      const commentsWith = (name: string) => discussed.comments.map(({ text }) => text)
        .filter((text) => within(screen.getByText(text).closest("article")!).queryByRole("button", { name }));
      expect(commentsWith("editComment")).toEqual(edit);
      expect(commentsWith("deleteComment")).toEqual(remove);
    });

    it("saves an edited comment", async () => {
      jest.mocked(updateRecipeComment).mockResolvedValue({ ...discussed, comments: [ownerComment, { ...comment, text: "Just right" }] });
      const card = await renderAs(commenter);
      fireEvent.click(card.getByRole("button", { name: "editComment" }));
      const input = card.getByRole("textbox", { name: "editComment" });
      expect(input).toHaveValue("Too salty");
      expect(input).toHaveFocus();
      expect(input).toHaveProperty("selectionStart", "Too salty".length);

      fireEvent.change(input, { target: { value: "  " } });
      expect(card.getByRole("button", { name: "save" })).toBeDisabled();
      fireEvent.change(input, { target: { value: "Just right" } });
      fireEvent.click(card.getByRole("button", { name: "save" }));

      await waitFor(() => expect(card.queryByRole("textbox")).not.toBeInTheDocument());
      expect(card.getByText("Just right")).toBeInTheDocument();
      expect(updateRecipeComment).toHaveBeenCalledWith(recipe.id, "comment-2", "Just right", "token");
      expect(card.getByRole("button", { name: "editComment" })).toHaveFocus();
      expect(showSuccess).toHaveBeenCalledWith("commentUpdatedSuccess");
    });

    it("keeps the draft when saving fails and discards it on cancel", async () => {
      const error = new Error("offline");
      jest.mocked(updateRecipeComment).mockRejectedValue(error);
      const card = await renderAs(commenter);
      fireEvent.click(card.getByRole("button", { name: "editComment" }));
      fireEvent.change(card.getByRole("textbox"), { target: { value: "Just right" } });
      fireEvent.click(card.getByRole("button", { name: "save" }));

      await waitFor(() => expect(showApiError).toHaveBeenCalledWith(error, "commentError"));
      await waitFor(() => expect(card.getByRole("button", { name: "cancel" })).toBeEnabled());
      expect(card.getByRole("textbox")).toHaveValue("Just right");

      fireEvent.click(card.getByRole("button", { name: "cancel" }));
      expect(card.getByText("Too salty")).toBeInTheDocument();
      fireEvent.click(card.getByRole("button", { name: "editComment" }));
      expect(card.getByRole("textbox")).toHaveValue("Too salty");
      expect(updateRecipeComment).toHaveBeenCalledTimes(1);
    });

    it("deletes a comment only after confirmation", async () => {
      jest.mocked(deleteRecipeComment).mockResolvedValue(recipe);
      const card = await renderAs(commenter);
      fireEvent.click(card.getByRole("button", { name: "deleteComment" }));
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "cancel" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(deleteRecipeComment).not.toHaveBeenCalled();

      fireEvent.click(card.getByRole("button", { name: "deleteComment" }));
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "delete" }));
      await waitFor(() => expect(screen.queryByText("Too salty")).not.toBeInTheDocument());
      expect(deleteRecipeComment).toHaveBeenCalledWith(recipe.id, "comment-2", "token");
      expect(screen.getByText("Delicious!")).toBeInTheDocument();
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(showSuccess).toHaveBeenCalledWith("commentDeletedSuccess");
    });

    it("keeps the comment when deleting fails", async () => {
      const error = new Error("offline");
      jest.mocked(deleteRecipeComment).mockRejectedValue(error);
      const card = await renderAs(commenter);
      fireEvent.click(card.getByRole("button", { name: "deleteComment" }));
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "delete" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      expect(showApiError).toHaveBeenCalledWith(error, "deleteError");
      expect(screen.getByText("Too salty")).toBeInTheDocument();
    });
  });
});
