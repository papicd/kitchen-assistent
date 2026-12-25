import { act, fireEvent, render, screen } from "@testing-library/react";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { CollectionPicker, usePickerCollections } from "./CollectionPicker";
import { addRecipeToCollection, createRecipeCollection, getRecipeCollections } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { RecipeCollection } from "@/lib/types";

jest.mock("@/lib/api", () => ({ addRecipeToCollection: jest.fn(), createRecipeCollection: jest.fn(), getRecipeCollections: jest.fn() }));
jest.mock("@/lib/auth", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/useTranslation", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const showApiError = jest.fn();
const showSuccess = jest.fn();
const onAdded = jest.fn();
const existing = { id: "one", name: "Dinners", recipeIds: ["recipe"] };
const another = { id: "two", name: "Lunch", recipeIds: [] };

function Picker({ initial }: { initial: RecipeCollection[] }) {
  const [collections, setCollections] = useState(initial);
  return <CollectionPicker recipeId="recipe" collections={collections} onAdded={onAdded}
    onCollectionChange={(updated) => setCollections((previous) => [...previous.filter((item) => item.id !== updated.id), updated])} />;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useAuth).mockReturnValue({
    token: "token", showApiError, showSuccess,
  } as unknown as ReturnType<typeof useAuth>);
});

it("shows the current collection and immediately adds to a selected collection", async () => {
  jest.mocked(addRecipeToCollection).mockResolvedValue({ ...another, recipeIds: ["recipe"] });
  render(<Picker initial={[existing, another]} />);
  const select = screen.getByRole("combobox", { name: "chooseCollection" });
  expect(select).toHaveTextContent("Dinners");
  fireEvent.click(select);
  fireEvent.click(screen.getByRole("option", { name: "Lunch" }));
  await waitFor(() => expect(select).toHaveTextContent("Lunch"));
  expect(addRecipeToCollection).toHaveBeenCalledWith("two", "recipe", "token");
  expect(onAdded).toHaveBeenCalled();
});

it("creates a first collection and adds the recipe", async () => {
  jest.mocked(createRecipeCollection).mockResolvedValue(another);
  jest.mocked(addRecipeToCollection).mockResolvedValue({ ...another, recipeIds: ["recipe"] });
  render(<Picker initial={[]} />);
  fireEvent.click(screen.getByRole("combobox"));
  fireEvent.click(screen.getByRole("option", { name: "createCollectionButton" }));
  fireEvent.change(screen.getByRole("textbox", { name: "newCollectionName" }), { target: { value: " Lunch " } });
  fireEvent.click(screen.getByRole("button", { name: "createCollectionButton" }));
  await waitFor(() => expect(screen.getByRole("combobox")).toHaveTextContent("Lunch"));
  expect(createRecipeCollection).toHaveBeenCalledWith("Lunch", "token");
  expect(addRecipeToCollection).toHaveBeenCalledWith("two", "recipe", "token");
});

it("retains a newly created collection for retry when adding fails", async () => {
  const error = new Error("offline");
  jest.mocked(createRecipeCollection).mockResolvedValue(another);
  jest.mocked(addRecipeToCollection).mockRejectedValueOnce(error).mockResolvedValueOnce({ ...another, recipeIds: ["recipe"] });
  render(<Picker initial={[]} />);
  fireEvent.click(screen.getByRole("combobox"));
  fireEvent.click(screen.getByRole("option", { name: "createCollectionButton" }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Lunch" } });
  fireEvent.click(screen.getByRole("button", { name: "createCollectionButton" }));
  await waitFor(() => expect(showApiError).toHaveBeenCalledWith(error, "collectionAddRecipeFailed"));
  fireEvent.click(screen.getByRole("combobox"));
  fireEvent.click(screen.getByRole("option", { name: "Lunch" }));
  await waitFor(() => expect(screen.getByRole("combobox")).toHaveTextContent("Lunch"));
  expect(createRecipeCollection).toHaveBeenCalledTimes(1);
});

it("keeps the name available when creation fails", async () => {
  const error = new Error("duplicate");
  jest.mocked(createRecipeCollection).mockRejectedValue(error);
  render(<Picker initial={[]} />);
  fireEvent.click(screen.getByRole("combobox"));
  fireEvent.click(screen.getByRole("option", { name: "createCollectionButton" }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Lunch" } });
  fireEvent.click(screen.getByRole("button", { name: "createCollectionButton" }));
  await waitFor(() => expect(showApiError).toHaveBeenCalledWith(error, "collectionCreateFailed"));
  expect(screen.getByRole("textbox")).toHaveValue("Lunch");
  expect(addRecipeToCollection).not.toHaveBeenCalled();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function SharedPickers({ token = "token" }: { token?: string | null }) {
  const { collections, setCollections, loadCollections, collectionsLoading } = usePickerCollections(token, Boolean(token));
  return <>
    {["recipe", "other"].map((id) => <CollectionPicker key={id} recipeId={id} collections={collections}
      onOpen={loadCollections} loading={collectionsLoading}
      onCollectionChange={(updated) => setCollections((previous) => [...previous.filter((item) => item.id !== updated.id), updated])} />)}
  </>;
}

it("fetches only on opening, refreshes each time, and shares loaded collections", async () => {
  const first = deferred<RecipeCollection[]>();
  jest.mocked(getRecipeCollections).mockReturnValueOnce(first.promise).mockResolvedValueOnce([another]);
  render(<SharedPickers />);
  const [picker, otherPicker] = screen.getAllByRole("combobox");
  expect(picker).toHaveTextContent("chooseCollection");
  expect(getRecipeCollections).not.toHaveBeenCalled();
  fireEvent.click(picker);
  expect(getRecipeCollections).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("option", { name: "createCollectionButton" })).not.toHaveAttribute("aria-disabled");
  await act(async () => first.resolve([existing]));
  expect(picker).toHaveTextContent("Dinners");
  fireEvent.click(picker);
  fireEvent.click(otherPicker);
  expect(getRecipeCollections).toHaveBeenCalledTimes(2);
  expect(await screen.findByRole("option", { name: "Lunch" })).toBeInTheDocument();
  expect(picker).toHaveTextContent("chooseCollection");
});

it("allows preparing a collection while loading but waits to submit", async () => {
  const request = deferred<RecipeCollection[]>();
  jest.mocked(getRecipeCollections).mockReturnValueOnce(request.promise);
  jest.mocked(createRecipeCollection).mockResolvedValue(another);
  jest.mocked(addRecipeToCollection).mockResolvedValue({ ...another, recipeIds: ["recipe"] });
  render(<SharedPickers />);
  fireEvent.click(screen.getAllByRole("combobox")[0]);
  fireEvent.click(screen.getByRole("option", { name: "createCollectionButton" }));
  const name = screen.getByRole("textbox", { name: "newCollectionName" });
  fireEvent.change(name, { target: { value: "Lunch" } });
  const submit = screen.getByRole("button", { name: "createCollectionButton" });
  expect(submit).toBeDisabled();
  expect(createRecipeCollection).not.toHaveBeenCalled();
  await act(async () => request.resolve([]));
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
  await waitFor(() => expect(addRecipeToCollection).toHaveBeenCalledWith("two", "recipe", "token"));
});

it("ignores older responses and reports only current errors", async () => {
  const first = deferred<RecipeCollection[]>();
  const second = deferred<RecipeCollection[]>();
  jest.mocked(getRecipeCollections).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  render(<SharedPickers />);
  const [one, two] = screen.getAllByRole("combobox");
  fireEvent.click(one);
  fireEvent.click(two);
  await act(async () => second.resolve([another]));
  await act(async () => first.reject(new Error("stale")));
  expect(screen.getAllByRole("option", { name: "Lunch" })).toHaveLength(2);
  expect(showApiError).not.toHaveBeenCalled();
  fireEvent.click(two);
  const error = new Error("offline");
  jest.mocked(getRecipeCollections).mockRejectedValueOnce(error);
  fireEvent.click(two);
  await waitFor(() => expect(showApiError).toHaveBeenCalledWith(error, "collectionAddRecipeFailed"));
});

it("ignores collection responses after logout and unmount", async () => {
  const first = deferred<RecipeCollection[]>();
  jest.mocked(getRecipeCollections).mockReturnValueOnce(first.promise);
  const { rerender, unmount } = render(<SharedPickers />);
  fireEvent.click(screen.getAllByRole("combobox")[0]);
  rerender(<SharedPickers token={null} />);
  await act(async () => first.resolve([existing]));
  expect(screen.getAllByRole("combobox")[0]).toHaveTextContent("chooseCollection");
  const second = deferred<RecipeCollection[]>();
  jest.mocked(getRecipeCollections).mockReturnValueOnce(second.promise);
  rerender(<SharedPickers />);
  fireEvent.click(screen.getAllByRole("combobox")[1]);
  unmount();
  await act(async () => second.reject(new Error("offline")));
  expect(showApiError).not.toHaveBeenCalled();
});

it("keeps a completed add when an older refresh resolves afterward", async () => {
  const add = deferred<RecipeCollection>();
  const refresh = deferred<RecipeCollection[]>();
  jest.mocked(getRecipeCollections).mockResolvedValueOnce([another]).mockReturnValueOnce(refresh.promise);
  jest.mocked(addRecipeToCollection).mockReturnValueOnce(add.promise);
  render(<SharedPickers />);
  const [one, two] = screen.getAllByRole("combobox");
  fireEvent.click(one);
  fireEvent.click(await screen.findByRole("option", { name: "Lunch" }));
  expect(one).toBeDisabled();
  fireEvent.click(two);
  await act(async () => add.resolve({ ...another, recipeIds: ["recipe"] }));
  expect(one).toHaveTextContent("Lunch");
  await act(async () => refresh.resolve([another]));
  expect(one).toHaveTextContent("Lunch");
});

it("ignores a pending add after the account changes", async () => {
  const add = deferred<RecipeCollection>();
  jest.mocked(addRecipeToCollection).mockReturnValueOnce(add.promise);
  const onCollectionChange = jest.fn();
  const { rerender } = render(<CollectionPicker recipeId="recipe" collections={[another]} onCollectionChange={onCollectionChange} />);
  fireEvent.click(screen.getByRole("combobox"));
  fireEvent.click(screen.getByRole("option", { name: "Lunch" }));
  jest.mocked(useAuth).mockReturnValue({ token: "new-token", showApiError, showSuccess } as unknown as ReturnType<typeof useAuth>);
  rerender(<CollectionPicker recipeId="recipe" collections={[]} onCollectionChange={onCollectionChange} />);
  await act(async () => add.resolve({ ...another, recipeIds: ["recipe"] }));
  expect(onCollectionChange).not.toHaveBeenCalled();
  expect(onAdded).not.toHaveBeenCalled();
  expect(showSuccess).not.toHaveBeenCalled();
  expect(screen.getByRole("combobox")).toBeEnabled();
});
