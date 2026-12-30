import { fireEvent, render, screen } from "@testing-library/react";
import { waitFor } from "@testing-library/dom";
import UserRecipesPage from "./page";
import { getUserRecipesPage, getSavedRecipes } from "@/lib/api";
import { useAuth } from "@/lib/auth";

jest.mock("@/lib/api", () => ({
  getUserRecipesPage: jest.fn(),
  getSavedRecipes: jest.fn(),
  getRecipeTypes: jest.fn(),
  toggleSaveRecipe: jest.fn(),
}));
jest.mock("@/lib/auth", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/useTranslation", () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});

const recipe = (id: string) => ({
  id, title: `Recipe ${id}`, shortDescription: "", ingredients: [], types: [],
  preparationTime: "", servings: "", postedByRecommendedUser: false,
  author: { id: "author", username: "cook", firstName: "", lastName: "", email: "", isAdmin: false, isRecommended: false },
  averageRating: 0, ratingsCount: 0,
});
const showApiError = jest.fn();
const showSuccess = jest.fn();

describe("user recipes browse", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.IntersectionObserver = class {
      observe() {}
      disconnect() {}
      unobserve() {}
    } as unknown as typeof IntersectionObserver;
    jest.mocked(useAuth).mockReturnValue({
      token: null, isLoggedIn: false, showApiError, showSuccess,
    } as unknown as ReturnType<typeof useAuth>);
    jest.mocked(getUserRecipesPage).mockImplementation(async (filters = {}) => ({
      items: [recipe(String(filters.page))], total: 2, page: filters.page ?? 1,
      limit: 12, totalPages: 2, hasMore: filters.page === 1,
    }));
  });

  it("allows guests to browse, paginate, filter and sort", async () => {
    render(<UserRecipesPage />);
    expect(await screen.findByText("Recipe 1")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "userRecipes" })).toBeInTheDocument();
    expect(getSavedRecipes).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "loadMoreRecipes" }));
    expect(await screen.findByText("Recipe 2")).toBeInTheDocument();
    expect(getUserRecipesPage).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, limit: 12 }));

    fireEvent.change(screen.getByLabelText("groceriesFilterLabel"), { target: { value: " egg " } });
    await waitFor(() => expect(getUserRecipesPage).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1, groceries: "egg",
    })));
    await waitFor(() => expect(screen.queryByText("Recipe 2")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "clearFilters" }));
    await waitFor(() => expect(getUserRecipesPage).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1, groceries: undefined,
    })));
    fireEvent.change(screen.getByLabelText("sortByLabel"), { target: { value: "rating" } });
    await waitFor(() => expect(getUserRecipesPage).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1, sort: "rating",
    })));
  });

  it("keeps the current recipes under the spinner while new filters load", async () => {
    render(<UserRecipesPage />);
    expect(screen.getByRole("status")).toHaveTextContent("loadingRecipes");
    expect(screen.queryByText("recipesFound")).not.toBeInTheDocument();
    expect(await screen.findByText("Recipe 1")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    jest.mocked(getUserRecipesPage).mockReturnValue(new Promise(() => {}));
    fireEvent.change(screen.getByLabelText("groceriesFilterLabel"), { target: { value: "egg" } });
    expect(await screen.findByRole("status")).toHaveTextContent("loadingRecipes");
    expect(screen.getByText("Recipe 1")).toBeInTheDocument();
  });

  it("renders a browse error for guests", async () => {
    jest.mocked(getUserRecipesPage).mockRejectedValue(new Error("network"));
    render(<UserRecipesPage />);
    expect(await screen.findByText("recipesUnavailable")).toBeInTheDocument();
    expect(showApiError).toHaveBeenCalled();
  });
});
