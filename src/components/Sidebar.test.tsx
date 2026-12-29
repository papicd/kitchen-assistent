import { render, screen } from "@testing-library/react";
import { within } from "@testing-library/dom";
import { Sidebar } from "./Sidebar";
import { useAuth } from "@/lib/auth";

jest.mock("next/navigation", () => ({ usePathname: () => "/user-recipes" }));
jest.mock("@/lib/auth", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/api", () => ({
  getNotifications: jest.fn().mockResolvedValue({ unreadCount: 0 }),
  getChatConversations: jest.fn().mockResolvedValue({ totalUnread: 0 }),
}));
jest.mock("@/lib/useTranslation", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe("Sidebar recipe and admin navigation", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("shows user recipes immediately after all recipes for guests", () => {
    jest.mocked(useAuth).mockReturnValue({ user: null, token: null, isLoggedIn: false } as ReturnType<typeof useAuth>);
    render(<Sidebar />);

    const sidebar = screen.getByRole("complementary");
    const links = within(sidebar).getAllByRole("link");
    const allRecipes = links.findIndex((link) => link.getAttribute("href") === "/recipes");
    expect(links[allRecipes + 1]).toHaveAttribute("href", "/user-recipes");
    expect(links[allRecipes + 1]).toHaveAttribute("aria-current", "page");
    expect(within(sidebar).queryByRole("link", { name: "ingredients" })).not.toBeInTheDocument();
    expect(within(sidebar).queryByRole("link", { name: "ingredientReviewTitle" })).not.toBeInTheDocument();
  });

  it.each([false, true])("shows ingredients to every user and their review only to admins (isAdmin=%s)", (isAdmin) => {
    jest.mocked(useAuth).mockReturnValue({
      user: { username: "test", isAdmin }, token: "token", isLoggedIn: true,
    } as ReturnType<typeof useAuth>);
    render(<Sidebar />);

    const sidebar = screen.getByRole("complementary");
    expect(within(sidebar).getByRole("link", { name: "ingredients" })).toHaveAttribute("href", "/ingredients");
    const review = within(sidebar).queryByRole("link", { name: "ingredientReviewTitle" });
    if (isAdmin) {
      expect(review).toHaveAttribute("href", "/admin/ingredients");
    } else {
      expect(review).not.toBeInTheDocument();
    }
    expect(within(sidebar).getByRole("link", { name: "userRecipes" })).toHaveAttribute("href", "/user-recipes");
  });
});
