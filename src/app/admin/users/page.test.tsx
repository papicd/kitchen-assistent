import { render, screen } from "@testing-library/react";
import { waitFor, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import AdminUsersPage from "./page";
import { deleteRecipeComment, getAdminComments, getAdminStats, getAuditLog, getCatalogIngredients, getIngredientTypes, getUsers } from "@/lib/api";
import { useAuth } from "@/lib/auth";

jest.mock("@/lib/api", () => ({
  createRecipeType: jest.fn(), deleteRecipeComment: jest.fn(), deleteRecipeType: jest.fn(), getAdminComments: jest.fn(),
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

  describe("comment deletion", () => {
    const recipe = { id: "r1", title: "Soup" };
    const first = { id: "c1", text: "Great recipe", createdAt: "2026-01-02T10:00:00Z", author: current, recipe };
    const second = { id: "c2", text: "Too salty", createdAt: "2026-01-01T10:00:00Z", author: current, recipe };
    const page = (items: typeof first[], number: number, totalPages: number) =>
      ({ items, total: totalPages, page: number, limit: 20, totalPages, hasMore: number < totalPages });

    async function openComments() {
      jest.mocked(useAuth).mockReturnValue({
        user: { ...current, isSuperAdmin: true }, token: "token", isLoggedIn: true, showApiError, showSuccess,
      } as unknown as ReturnType<typeof useAuth>);
      const user = userEvent.setup();
      render(<AdminUsersPage />);
      await user.click(screen.getByRole("button", { name: "adminCommentsTab" }));
      await screen.findByText("Great recipe");
      return user;
    }

    it("deletes a comment after confirmation and fills the page without a spinner", async () => {
      let finishReload = () => {};
      jest.mocked(getAdminComments).mockResolvedValueOnce(page([first], 1, 2)).mockReturnValueOnce(
        new Promise((resolve) => { finishReload = () => resolve(page([second], 1, 1)); }),
      );
      jest.mocked(deleteRecipeComment).mockResolvedValue({} as never);
      const user = await openComments();
      await user.click(screen.getByRole("button", { name: "deleteComment" }));
      expect(deleteRecipeComment).not.toHaveBeenCalled();
      await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "delete" }));

      await waitFor(() => expect(screen.queryByText("Great recipe")).not.toBeInTheDocument());
      expect(deleteRecipeComment).toHaveBeenCalledWith("r1", "c1", "token");
      expect(showSuccess).toHaveBeenCalledWith("commentDeletedSuccess");
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(screen.queryByText("adminCommentsLoading")).not.toBeInTheDocument();
      finishReload();
      expect(await screen.findByText("Too salty")).toBeInTheDocument();
      expect(getAdminComments).toHaveBeenLastCalledWith("token", { page: 1, limit: 20 });
    });

    it("goes back a page after deleting the only comment on the last page", async () => {
      jest.mocked(getAdminComments).mockResolvedValueOnce(page([first], 1, 2))
        .mockResolvedValueOnce(page([second], 2, 2)).mockResolvedValueOnce(page([first], 1, 1));
      jest.mocked(deleteRecipeComment).mockResolvedValue({} as never);
      const user = await openComments();
      await user.click(screen.getByRole("button", { name: "next" }));
      await screen.findByText("Too salty");
      await user.click(screen.getByRole("button", { name: "deleteComment" }));
      await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "delete" }));

      expect(await screen.findByText("Great recipe")).toBeInTheDocument();
      expect(deleteRecipeComment).toHaveBeenCalledWith("r1", "c2", "token");
      expect(jest.mocked(getAdminComments).mock.calls.map(([, query]) => query?.page)).toEqual([1, 2, 1]);
    });

    it("keeps the comment when deleting fails", async () => {
      const error = new Error("offline");
      jest.mocked(deleteRecipeComment).mockRejectedValue(error);
      const user = await openComments();
      await user.click(screen.getByRole("button", { name: "deleteComment" }));
      await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "delete" }));

      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      expect(showApiError).toHaveBeenCalledWith(error, "deleteError");
      expect(screen.getByText("Great recipe")).toBeInTheDocument();
      expect(getAdminComments).toHaveBeenCalledTimes(1);
    });

    it("names comment deletions in the audit log", async () => {
      jest.mocked(getAuditLog).mockResolvedValue({
        items: [{ id: "a1", adminId: "1", adminUsername: "admin", action: "delete_comment", targetId: "c1", targetName: "@ana · Soup", createdAt: "2026-01-02T10:00:00Z" }],
        total: 1, page: 1, limit: 5, totalPages: 1,
      });
      await openComments();
      await userEvent.click(screen.getByRole("button", { name: "adminAuditTab" }));
      expect(await screen.findByText("auditActionDeleteComment")).toBeInTheDocument();
    });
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
