import { waitFor, within } from "@testing-library/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createIngredient, deleteIngredient, getIngredients, updateIngredient } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { IngredientDetails, PaginatedIngredients } from "@/lib/types";
import IngredientsPage from "./page";

jest.mock("@/lib/api", () => ({
  createIngredient: jest.fn(), deleteIngredient: jest.fn(), getIngredients: jest.fn(), updateIngredient: jest.fn(),
}));
jest.mock("@/lib/auth", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/useTranslation", () => ({ useTranslation: () => ({ t: translate }) }));

function translate(key: string, values?: Record<string, string | number>) {
  return values ? `${key} ${Object.values(values).join(" ")}` : key;
}

const showApiError = jest.fn();
const showSuccess = jest.fn();
const milk: IngredientDetails = { id: "milk", name: "Mlijeko", variant: null, typeId: "dairy", otherNames: ["mlijeka", "mleko"] };
const flour: IngredientDetails = { id: "flour", name: "Brašno", variant: "integralno", typeId: null, otherNames: [] };

const response = (items: IngredientDetails[], extra: Partial<PaginatedIngredients> = {}): PaginatedIngredients => ({
  items, types: [{ id: "dairy", name: "Mlečni proizvodi" }, { id: "grain", name: "Žitarice" }],
  total: items.length, page: 1, limit: 30, totalPages: 1, ...extra,
});

function logIn(isAdmin: boolean) {
  jest.mocked(useAuth).mockReturnValue({
    token: "token", user: { username: "test", isAdmin }, isLoggedIn: true, showApiError, showSuccess,
  } as unknown as ReturnType<typeof useAuth>);
}

const otherNames = () => screen.getAllByRole("textbox", { name: /^ingredientOtherNameLabel/ })
  .map((input: HTMLElement) => (input as HTMLInputElement).value);

beforeEach(() => {
  jest.resetAllMocks();
  logIn(true);
  jest.mocked(getIngredients).mockResolvedValue(response([flour, milk]));
});

it("asks guests to log in without loading ingredients", () => {
  jest.mocked(useAuth).mockReturnValue({ token: null, user: null, isLoggedIn: false } as unknown as ReturnType<typeof useAuth>);
  render(<IngredientsPage />);
  expect(screen.getByText("ingredientsLoginRequired")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "login" })).toHaveAttribute("href", "/login");
  expect(getIngredients).not.toHaveBeenCalled();
});

it("shows every property to regular users without editing", async () => {
  logIn(false);
  render(<IngredientsPage />);
  expect(await screen.findByRole("heading", { name: "Brašno integralno" })).toBeInTheDocument();
  const item = screen.getByRole("heading", { name: "Mlijeko" }).closest("li") as HTMLElement;
  expect(item).toHaveTextContent("Mlečni proizvodi");
  expect(item).toHaveTextContent("ingredientOtherNames: mlijeka, mleko");
  expect(getIngredients).toHaveBeenCalledWith("token", { query: "", type: "", page: 1, limit: 30 });
  for (const name of [/^edit/, /^delete/, "addRecipeAddIngredient"]) {
    expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  }
});

it("shortens a long list of alternative names until asked for all of them", async () => {
  const names = Array.from({ length: 14 }, (_, index) => `naziv${index + 1}`);
  jest.mocked(getIngredients).mockResolvedValue(response([{ ...milk, otherNames: names }]));
  const user = userEvent.setup();
  render(<IngredientsPage />);
  const list = await screen.findByText(/naziv10…/);
  expect(list).not.toHaveTextContent("naziv11");

  await user.click(screen.getByRole("button", { name: "showMoreIngredientNames 4" }));
  expect(list).toHaveTextContent(names.join(", "));
  await user.click(screen.getByRole("button", { name: "showFewerIngredientNames" }));
  expect(list).not.toHaveTextContent("naziv11");
});

it("adds an ingredient with any number of alternative names and is ready for the next one", async () => {
  jest.mocked(createIngredient).mockResolvedValue({ ...milk, id: "new", name: "Jogurt" });
  const user = userEvent.setup();
  render(<IngredientsPage />);
  await screen.findByText("Mlijeko");
  await user.click(screen.getByRole("button", { name: "addRecipeAddIngredient" }));

  const name = screen.getByLabelText("ingredientNameLabel");
  expect(name).toHaveFocus();
  await user.type(name, " Jogurt ");
  await user.type(screen.getByLabelText(/^ingredientReviewVariant/), "grčki");
  const form = within(screen.getByRole("form", { name: "addRecipeAddIngredient" }));
  await user.click(form.getByRole("combobox", { name: "ingredientReviewType" }));
  await user.click(screen.getByRole("option", { name: "Mlečni proizvodi" }));

  await user.type(form.getByRole("textbox", { name: "ingredientOtherNameLabel 1" }), "jogurta{Enter}kiselo mleko{Enter}{Backspace}");
  expect(otherNames()).toEqual(["jogurta", "kiselo mleko"]);
  expect(form.getByRole("textbox", { name: "ingredientOtherNameLabel 2" })).toHaveFocus();
  await user.click(form.getByRole("button", { name: "addIngredientOtherName" }));
  await user.paste("- jogurti\n- jogurt 2,8%, jogurtom;jogurtu");
  expect(otherNames()).toEqual(["jogurta", "kiselo mleko", "jogurti", "jogurt 2,8%", "jogurtom", "jogurtu"]);
  await user.click(form.getByRole("button", { name: "pantryRemove kiselo mleko" }));
  expect(createIngredient).not.toHaveBeenCalled();

  await user.click(form.getByRole("button", { name: "save" }));
  expect(createIngredient).toHaveBeenCalledWith({
    name: "Jogurt", variant: "grčki", typeId: "dairy", otherNames: ["jogurta", "jogurti", "jogurt 2,8%", "jogurtom", "jogurtu"],
  }, "token");
  await waitFor(() => expect(screen.getByLabelText("ingredientNameLabel")).toHaveValue(""));
  expect(screen.getByLabelText("ingredientNameLabel")).toHaveFocus();
  expect(otherNames()).toEqual([""]);
  expect(showSuccess).toHaveBeenCalledWith("ingredientCreated Jogurt");
  await waitFor(() => expect(getIngredients).toHaveBeenCalledTimes(2));

  await user.click(screen.getByRole("button", { name: "close" }));
  expect(screen.queryByRole("form")).not.toBeInTheDocument();
});

it("keeps the entered values when saving fails", async () => {
  jest.mocked(createIngredient).mockRejectedValue(new Error("duplicate"));
  const user = userEvent.setup();
  render(<IngredientsPage />);
  await user.click(await screen.findByRole("button", { name: "addRecipeAddIngredient" }));
  await user.type(screen.getByLabelText("ingredientNameLabel"), "Mleko{Enter}");
  await waitFor(() => expect(showApiError).toHaveBeenCalledWith(expect.any(Error), "cannotSaveIngredient"));
  expect(createIngredient).toHaveBeenCalledWith({ name: "Mleko", variant: null, typeId: null, otherNames: [] }, "token");
  expect(screen.getByLabelText("ingredientNameLabel")).toHaveValue("Mleko");
  expect(screen.getByRole("button", { name: "save" })).toBeEnabled();
});

it("edits an ingredient in place", async () => {
  jest.mocked(updateIngredient).mockRejectedValueOnce(new Error("duplicate"))
    .mockResolvedValueOnce({ ...milk, name: "Mleko", typeId: null, otherNames: ["mlijeko"] });
  const user = userEvent.setup();
  render(<IngredientsPage />);
  await user.click(await screen.findByRole("button", { name: "edit Mlijeko" }));

  const form = within(screen.getByRole("form", { name: "editIngredientTitle Mlijeko" }));
  expect(form.getByLabelText("ingredientNameLabel")).toHaveValue("Mlijeko");
  expect(form.getByRole("combobox")).toHaveTextContent("Mlečni proizvodi");
  expect(otherNames()).toEqual(["mlijeka", "mleko"]);
  await user.clear(form.getByLabelText("ingredientNameLabel"));
  await user.type(form.getByLabelText("ingredientNameLabel"), "Mleko");
  await user.click(form.getByRole("button", { name: "save" }));
  await waitFor(() => expect(showApiError).toHaveBeenCalledWith(expect.any(Error), "cannotSaveIngredient"));
  expect(form.getByLabelText("ingredientNameLabel")).toHaveValue("Mleko");

  await user.click(form.getByRole("button", { name: "save" }));
  expect(updateIngredient).toHaveBeenLastCalledWith("milk", {
    name: "Mleko", variant: null, typeId: "dairy", otherNames: ["mlijeka", "mleko"],
  }, "token");
  expect(await screen.findByRole("button", { name: "edit Mleko" })).toHaveFocus();
  expect(screen.getByText(/mlijeko$/)).toBeInTheDocument();
  expect(screen.queryByRole("form")).not.toBeInTheDocument();
  expect(getIngredients).toHaveBeenCalledTimes(1);

  await user.click(screen.getByRole("button", { name: "edit Mleko" }));
  await user.click(screen.getByRole("button", { name: "cancel" }));
  expect(updateIngredient).toHaveBeenCalledTimes(2);
});

it("deletes an ingredient only after confirmation", async () => {
  jest.mocked(deleteIngredient).mockResolvedValue({ success: true });
  const user = userEvent.setup();
  render(<IngredientsPage />);
  await user.click(await screen.findByRole("button", { name: "delete Brašno integralno" }));
  expect(deleteIngredient).not.toHaveBeenCalled();
  const dialog = screen.getByRole("alertdialog");
  expect(dialog).toHaveTextContent("deleteIngredientConfirm Brašno integralno");

  jest.mocked(getIngredients).mockResolvedValue(response([milk]));
  await user.click(within(dialog).getByRole("button", { name: "delete" }));
  expect(deleteIngredient).toHaveBeenCalledWith("flour", "token");
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Brašno integralno" })).not.toBeInTheDocument());
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(screen.getByText("catalogIngredientsFound 1")).toBeInTheDocument();
});

it("searches, filters by type and changes pages", async () => {
  jest.mocked(getIngredients).mockResolvedValue(response([milk], { total: 40, totalPages: 2 }));
  const user = userEvent.setup();
  render(<IngredientsPage />);
  await screen.findByText("catalogIngredientsFound 40");
  expect(screen.getByRole("button", { name: "previous" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "next" }));
  await waitFor(() => expect(getIngredients).toHaveBeenLastCalledWith("token", { query: "", type: "", page: 2, limit: 30 }));

  await user.type(screen.getByRole("searchbox", { name: "searchCatalogIngredientsLabel" }), "mleko");
  await waitFor(() => expect(getIngredients).toHaveBeenLastCalledWith("token", { query: "mleko", type: "", page: 1, limit: 30 }));
  expect(getIngredients).toHaveBeenCalledTimes(3);

  jest.mocked(getIngredients).mockResolvedValue(response([]));
  await user.click(screen.getByRole("combobox", { name: "ingredientReviewType" }));
  await user.click(screen.getByRole("option", { name: "ingredientReviewNoType" }));
  expect(getIngredients).toHaveBeenLastCalledWith("token", { query: "mleko", type: "none", page: 1, limit: 30 });
  expect(await screen.findByText("noCatalogIngredients")).toBeInTheDocument();
});

it("shows an error instead of the list and recovers", async () => {
  jest.mocked(getIngredients).mockRejectedValueOnce(new Error("offline"));
  const user = userEvent.setup();
  render(<IngredientsPage />);
  expect(await screen.findByText("cannotLoadCatalogIngredients")).toBeInTheDocument();
  expect(showApiError).toHaveBeenCalledTimes(1);

  jest.mocked(getIngredients).mockResolvedValue(response([]));
  await user.type(screen.getByRole("searchbox"), "a{Backspace}b");
  expect(await screen.findByText("noCatalogIngredients")).toBeInTheDocument();
  expect(screen.queryByText("cannotLoadCatalogIngredients")).not.toBeInTheDocument();
});
