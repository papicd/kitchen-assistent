import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AdminUsersPage from "./page";
import { getAdminComments, getAdminStats, getAuditLog, getCatalogIngredients, getIngredientTypes, getUsers } from "@/lib/api";
import { useAuth } from "@/lib/auth";

jest.mock("@/lib/api", () => ({
  createRecipeType: jest.fn(), deleteRecipeType: jest.fn(), getAdminComments: jest.fn(),
  getAdminStats: jest.fn(), getAuditLog: jest.fn(), getRecipeTypes: jest.fn(), getUsers: jest.fn(),
  updateRecipeType: jest.fn(), updateUserAdmin: jest.fn(), updateUserRecommendation: jest.fn(),
  getCatalogIngredients: jest.fn(), getIngredientTypes: jest.fn(),
}));
jest.mock("@/lib/auth", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/useTranslation", () => ({ useTranslation: () => ({ t: translate }) }));

function translate(key: string) { return key; }
const showApiError = jest.fn();
const showSuccess = jest.fn();
const current = {
  id: "1", firstName: "Admin", lastName: "User", username: "admin",
  email: "admin@example.com", isAdmin: true, isRecommended: false,
};

describe("super admin panel", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAdminStats).mockResolvedValue({
      totalUsers: 2, totalRecipes: 1, adminUsers: 2, recommendedUsers: 0,
      newUsersThisWeek: 0, newRecipesThisWeek: 0,
    });
    jest.mocked(getAuditLog).mockResolvedValue({ items: [], total: 0, page: 1, limit: 5, totalPages: 1 });
    jest.mocked(getUsers).mockResolvedValue({
      items: [{ ...current, id: "2", isSuperAdmin: true, recipeCount: 0 }],
      total: 1, page: 1, limit: 10, totalPages: 1, hasMore: false, query: "",
    });
    jest.mocked(getAdminComments).mockResolvedValue({
      items: [{ id: "c1", text: "Great recipe", createdAt: "2026-01-01T10:00:00Z", author: current, recipe: { id: "r1", title: "Soup" } }],
      total: 1, page: 1, limit: 20, totalPages: 1, hasMore: false,
    });
  });

  it("shows all comments with recipe and author to super admins", async () => {
    jest.mocked(useAuth).mockReturnValue({
      user: { ...current, isSuperAdmin: true }, token: "token", isLoggedIn: true, showApiError, showSuccess,
    } as unknown as ReturnType<typeof useAuth>);
    const user = userEvent.setup();
    render(<AdminUsersPage />);
    await user.click(screen.getByRole("button", { name: "adminCommentsTab" }));
    expect(await screen.findByText("Great recipe")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Soup" })).toHaveAttribute("href", "/recipes/r1");
    expect(screen.getByRole("link", { name: "@admin" })).toHaveAttribute("href", "/profile/1");
    expect(getAdminComments).toHaveBeenCalledWith("token", { page: 1, limit: 20 });
  });

  it("hides comments from ordinary admins and disables removing super admins", async () => {
    jest.mocked(useAuth).mockReturnValue({
      user: current, token: "token", isLoggedIn: true, showApiError, showSuccess,
    } as unknown as ReturnType<typeof useAuth>);
    const user = userEvent.setup();
    render(<AdminUsersPage />);
    expect(screen.queryByRole("button", { name: "adminCommentsTab" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "adminUsersTab" }));
    expect(await screen.findByText("superAdmin")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Admin User/ })).toHaveAttribute("href", "/profile/2");
    expect(screen.getByRole("button", { name: "removeAdmin" })).toBeDisabled();
    expect(getAdminComments).not.toHaveBeenCalled();
  });

  it("lets every admin manage ingredient types", async () => {
    jest.mocked(useAuth).mockReturnValue({
      user: current, token: "token", isLoggedIn: true, showApiError, showSuccess,
    } as unknown as ReturnType<typeof useAuth>);
    jest.mocked(getIngredientTypes).mockResolvedValue({ items: [{ id: "t1", name: "Voće", ingredientCount: 0 }], untypedCount: 0 });
    jest.mocked(getCatalogIngredients).mockResolvedValue({ items: [], total: 0, page: 1, limit: 20, totalPages: 1 });
    const user = userEvent.setup();
    render(<AdminUsersPage />);
    expect(getIngredientTypes).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "adminIngredientTypesTab" }));
    expect(await screen.findByText("Voće")).toBeInTheDocument();
    expect(await screen.findByText("noCatalogIngredients")).toBeInTheDocument();
  });
});
