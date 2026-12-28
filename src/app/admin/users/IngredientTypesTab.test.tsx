import { waitFor, within } from "@testing-library/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  assignIngredientType, createIngredientType, deleteIngredientType, getCatalogIngredients, getIngredientTypes, updateIngredientType,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { IngredientTypesTab } from "./IngredientTypesTab";

jest.mock("@/lib/api", () => ({
  assignIngredientType: jest.fn(), createIngredientType: jest.fn(), deleteIngredientType: jest.fn(),
  getCatalogIngredients: jest.fn(), getIngredientTypes: jest.fn(), updateIngredientType: jest.fn(),
}));
jest.mock("@/lib/auth", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/useTranslation", () => ({ useTranslation: () => ({ t: translate }) }));

function translate(key: string, values?: Record<string, string | number>) {
  return values ? `${key} ${Object.values(values).join(" ")}` : key;
}

const showApiError = jest.fn();
const showSuccess = jest.fn();
const page = (items: { id: string; name: string; typeId: string | null }[]) => ({ items, total: items.length, page: 1, limit: 20, totalPages: 1 });
const row = (name: string) => screen.getByText(name, { selector: "article p" }).closest("article") as HTMLElement;

async function pick(user: ReturnType<typeof userEvent.setup>, dropdown: string, option: string) {
  await user.click(await screen.findByRole("combobox", { name: dropdown }));
  await user.click(screen.getByRole("option", { name: option }));
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(useAuth).mockReturnValue({ token: "token", showApiError, showSuccess } as unknown as ReturnType<typeof useAuth>);
  jest.mocked(getIngredientTypes).mockResolvedValue({
    items: [{ id: "fruit", name: "Voće", ingredientCount: 1 }, { id: "veg", name: "Povrće", ingredientCount: 0 }], untypedCount: 1,
  });
  jest.mocked(getCatalogIngredients).mockResolvedValue(page([
    { id: "1", name: "Jabuka", typeId: "fruit" }, { id: "2", name: "Paprika", typeId: null },
  ]));
});

it("creates, renames and sorts types", async () => {
  jest.mocked(createIngredientType).mockResolvedValue({ id: "spice", name: "Začini" });
  jest.mocked(updateIngredientType).mockResolvedValue({ id: "spice", name: "Čajevi" });
  const user = userEvent.setup();
  render(<IngredientTypesTab />);
  await screen.findByText("Voće");

  await user.type(screen.getByLabelText("recipeTypeNameLabel"), " Začini ");
  await user.click(screen.getByRole("button", { name: "addIngredientTypeButton" }));
  expect(createIngredientType).toHaveBeenCalledWith("Začini", "token");
  expect(await screen.findByText("Začini")).toBeInTheDocument();

  await user.click(within(row("Začini")).getByRole("button", { name: "edit" }));
  const input = screen.getByDisplayValue("Začini");
  await user.clear(input);
  await user.type(input, "Čajevi{Enter}");
  expect(updateIngredientType).toHaveBeenCalledWith("spice", "Čajevi", "token");
  await screen.findByText("Čajevi");
  expect(screen.getAllByRole("article").map((item: HTMLElement) => item.querySelector("p")?.textContent)).toEqual(["Čajevi", "Povrće", "Voće"]);
  expect(showSuccess).toHaveBeenCalledTimes(2);
});

it("keeps the entered name when creating fails", async () => {
  jest.mocked(createIngredientType).mockRejectedValue(new Error("duplicate"));
  const user = userEvent.setup();
  render(<IngredientTypesTab />);
  await user.type(screen.getByLabelText("recipeTypeNameLabel"), "Voće");
  await user.click(screen.getByRole("button", { name: "addIngredientTypeButton" }));
  await waitFor(() => expect(showApiError).toHaveBeenCalledWith(expect.any(Error), "cannotCreateIngredientType"));
  expect(screen.getByLabelText("recipeTypeNameLabel")).toHaveValue("Voće");
});

it("deletes a type after confirmation and reloads the ingredients", async () => {
  jest.mocked(deleteIngredientType).mockResolvedValue({ success: true });
  const user = userEvent.setup();
  render(<IngredientTypesTab />);
  await screen.findByText("Jabuka");
  jest.mocked(getCatalogIngredients).mockResolvedValue(page([{ id: "1", name: "Jabuka", typeId: null }]));

  await user.click(within(row("Voće")).getByRole("button", { name: "delete" }));
  expect(deleteIngredientType).not.toHaveBeenCalled();
  const dialog = screen.getByRole("alertdialog");
  expect(dialog).toHaveTextContent("deleteIngredientTypeConfirm Voće 1");
  await user.click(within(dialog).getByRole("button", { name: "delete" }));

  expect(deleteIngredientType).toHaveBeenCalledWith("fruit", "token");
  await waitFor(() => expect(screen.queryByText("Voće")).not.toBeInTheDocument());
  expect(await screen.findByRole("combobox", { name: "ingredientTypeSelectLabel Jabuka" })).toHaveTextContent("ingredientReviewNoType");
  expect(getCatalogIngredients).toHaveBeenCalledTimes(2);
  await user.click(screen.getByRole("combobox", { name: "ingredientTypeFilterLabel" }));
  expect(screen.getByRole("option", { name: "ingredientReviewNoType (2)" })).toBeInTheDocument();
});

it("saves a chosen type immediately and updates the usage counts", async () => {
  jest.mocked(assignIngredientType).mockResolvedValue({ id: "2", name: "Paprika", typeId: "veg" });
  const user = userEvent.setup();
  render(<IngredientTypesTab />);
  await pick(user, "ingredientTypeSelectLabel Paprika", "Povrće");
  expect(assignIngredientType).toHaveBeenCalledWith("2", "veg", "token");
  await waitFor(() => expect(row("Povrće")).toHaveTextContent("ingredientTypeUsage 1"));
  expect(screen.getByRole("combobox", { name: "ingredientTypeSelectLabel Paprika" })).toHaveTextContent("Povrće");

  await pick(user, "ingredientTypeSelectLabel Paprika", "ingredientReviewNoType");
  expect(assignIngredientType).toHaveBeenLastCalledWith("2", null, "token");
  await waitFor(() => expect(row("Povrće")).toHaveTextContent("ingredientTypeUsage 0"));
});

it("restores the previous type when saving fails", async () => {
  jest.mocked(assignIngredientType).mockRejectedValue(new Error("offline"));
  const user = userEvent.setup();
  render(<IngredientTypesTab />);
  await pick(user, "ingredientTypeSelectLabel Jabuka", "Povrće");
  await waitFor(() => expect(showApiError).toHaveBeenCalledWith(expect.any(Error), "cannotAssignIngredientType"));
  expect(screen.getByRole("combobox", { name: "ingredientTypeSelectLabel Jabuka" })).toHaveTextContent("Voće");
  expect(row("Voće")).toHaveTextContent("ingredientTypeUsage 1");
});

it("searches, filters and pages through the catalog", async () => {
  jest.mocked(getCatalogIngredients).mockImplementation(async (_token, filters) => ({
    ...page([{ id: "2", name: "Paprika", typeId: null }]), total: 30, page: filters?.page ?? 1, totalPages: 2,
  }));
  const user = userEvent.setup();
  render(<IngredientTypesTab />);
  await screen.findByText("Paprika");
  expect(getCatalogIngredients).toHaveBeenLastCalledWith("token", { query: "", type: "", page: 1, limit: 20 });

  await user.click(screen.getByRole("button", { name: "next" }));
  expect(getCatalogIngredients).toHaveBeenLastCalledWith("token", { query: "", type: "", page: 2, limit: 20 });
  await screen.findByText("Paprika");

  await pick(user, "ingredientTypeFilterLabel", "ingredientReviewNoType (1)");
  expect(getCatalogIngredients).toHaveBeenLastCalledWith("token", { query: "", type: "none", page: 1, limit: 20 });

  await user.type(screen.getByRole("searchbox"), " pap {Enter}");
  expect(getCatalogIngredients).toHaveBeenLastCalledWith("token", { query: "pap", type: "none", page: 1, limit: 20 });

  await user.click(screen.getByRole("button", { name: "clear" }));
  expect(getCatalogIngredients).toHaveBeenLastCalledWith("token", { query: "", type: "", page: 1, limit: 20 });
  await screen.findByText("Paprika");
});

it("shows a load failure without the assignment list", async () => {
  jest.mocked(getIngredientTypes).mockRejectedValue(new Error("offline"));
  render(<IngredientTypesTab />);
  expect(await screen.findByText("cannotLoadIngredientTypes")).toBeInTheDocument();
  expect(screen.queryByText("assignIngredientTypesTitle")).not.toBeInTheDocument();
  expect(getCatalogIngredients).not.toHaveBeenCalled();
});
