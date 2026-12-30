import { render, screen } from "@testing-library/react";
import { useAuth } from "@/lib/auth";
import AdminIngredientsPage from "./admin/ingredients/page";
import AdminUsersPage from "./admin/users/page";
import ConversationPage from "./chat/[userId]/page";
import ChatPage from "./chat/page";
import CollectionsPage from "./collections/page";
import EditRecipePage from "./edit-recipe/[id]/page";
import FindPage from "./find/page";
import IngredientsPage from "./ingredients/page";
import MealPlannerPage from "./meal-planner/page";
import MyRecipesPage from "./my-recipes/page";
import NotificationsPage from "./notifications/page";
import HomePage from "./page";
import PublicProfilePage from "./profile/[id]/page";
import ProfilePage from "./profile/page";
import RecipePage from "./recipes/[id]/page";
import RecipesPage from "./recipes/page";
import UserRecipesPage from "./user-recipes/page";

jest.mock("next/navigation", () => ({
  useParams: () => ({ id: "1", userId: "1" }),
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock("@/lib/auth", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/useTranslation", () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t, language: "en" }) };
});
// No request ever finishes, so every page stays in its loading state.
jest.mock("@/lib/api", () => Object.fromEntries(
  Object.keys(jest.requireActual("@/lib/api")).map((name) => [name, jest.fn(() => new Promise(() => {}))]),
));

const restoring = {
  user: null, token: null, isLoggedIn: false, authLoading: true, showApiError: jest.fn(), showSuccess: jest.fn(),
};
const signedIn = {
  ...restoring, user: { id: "me", isAdmin: true, isSuperAdmin: true }, token: "token", isLoggedIn: true, authLoading: false,
};

function mockAuth(auth: object) {
  jest.mocked(useAuth).mockReturnValue(auth as ReturnType<typeof useAuth>);
}

it.each([
  ["home", HomePage],
  ["recipes", RecipesPage],
  ["user recipes", UserRecipesPage],
  ["recipe", RecipePage],
  ["edit recipe", EditRecipePage],
  ["find", FindPage],
  ["ingredients", IngredientsPage],
  ["my recipes", MyRecipesPage],
  ["collections", CollectionsPage],
  ["meal planner", MealPlannerPage],
  ["notifications", NotificationsPage],
  ["chat", ChatPage],
  ["conversation", ConversationPage],
  ["own profile", ProfilePage],
  ["public profile", PublicProfilePage],
  ["admin users", AdminUsersPage],
  ["admin ingredients", AdminIngredientsPage],
])("%s page shows the pot, and no login prompt, until its data arrives", (_name, Page) => {
  global.fetch = jest.fn(() => new Promise<Response>(() => {}));
  mockAuth(restoring);
  const { container, rerender } = render(<Page />);
  const expectPot = () => {
    expect(container.querySelector("[role=status] svg.pot")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "login" })).not.toBeInTheDocument();
  };
  expectPot();
  mockAuth(signedIn);
  rerender(<Page />);
  expectPot();
});