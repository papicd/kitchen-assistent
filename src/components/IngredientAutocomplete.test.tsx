import { act, fireEvent, render, screen } from "@testing-library/react";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { searchIngredients } from "../lib/api";
import { IngredientAutocomplete } from "./IngredientAutocomplete";

jest.mock("../lib/api", () => ({ searchIngredients: jest.fn() }));
jest.mock("../lib/useTranslation", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

function Example({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return <IngredientAutocomplete value={value} onChange={setValue} label="Ingredient" />;
}

beforeEach(() => { jest.resetAllMocks(); });

it("debounces queries and replaces only the name with keyboard selection", async () => {
  jest.mocked(searchIngredients).mockResolvedValue([{ id: "1", name: "brašno" }]);
  render(<Example />);
  const input = screen.getByRole("combobox");
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "200 g br" } });
  expect(searchIngredients).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "200 g bra" } });
  expect(await screen.findByRole("option", { name: "brašno" })).toBeInTheDocument();
  expect(searchIngredients).toHaveBeenCalledTimes(1);
  expect(searchIngredients).toHaveBeenCalledWith("bra");
  fireEvent.keyDown(input, { key: "ArrowDown" });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(input).toHaveValue("200 g brašno");
  expect(input).toHaveAttribute("aria-expanded", "false");
});

it("ignores stale requests after input changes or popup closes", async () => {
  let resolveFirst!: (value: { id: string; name: string }[]) => void;
  jest.mocked(searchIngredients)
    .mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve; }))
    .mockResolvedValueOnce([{ id: "2", name: "onion" }]);
  render(<Example initial="bra" />);
  const input = screen.getByRole("combobox");
  fireEvent.focus(input);
  await waitFor(() => expect(searchIngredients).toHaveBeenCalledTimes(1));
  fireEvent.change(input, { target: { value: "onion" } });
  expect(await screen.findByRole("option", { name: "onion" })).toBeInTheDocument();
  await act(async () => { resolveFirst([{ id: "1", name: "brašno" }]); });
  expect(screen.queryByRole("option", { name: "brašno" })).not.toBeInTheDocument();
  fireEvent.keyDown(input, { key: "Escape" });
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  expect(searchIngredients).toHaveBeenCalledTimes(2);
});

it("shows errors and retries without losing free text", async () => {
  jest.mocked(searchIngredients).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([]);
  render(<Example initial="bra: 200 g" />);
  const input = screen.getByRole("combobox");
  fireEvent.focus(input);
  expect(await screen.findByRole("alert")).toHaveTextContent("pantrySuggestionsError");
  fireEvent.click(screen.getByRole("button", { name: "retry" }));
  expect(await screen.findByText("pantrySuggestionsEmpty")).toBeInTheDocument();
  expect(input).toHaveValue("bra: 200 g");
});

it("preserves a colon-delimited quantity and unit on selection", async () => {
  jest.mocked(searchIngredients).mockResolvedValue([{ id: "1", name: "brašno" }]);
  render(<Example initial="bra: 200 g" />);
  const input = screen.getByRole("combobox");
  fireEvent.focus(input);
  fireEvent.click(await screen.findByRole("option", { name: "brašno" }));
  expect(input).toHaveValue("brašno: 200 g");
});

it("does not fetch before opening and discards a late response after blur", async () => {
  let resolve!: (value: { id: string; name: string }[]) => void;
  jest.mocked(searchIngredients).mockReturnValue(new Promise((done) => { resolve = done; }));
  render(<Example initial="bra" />);
  expect(searchIngredients).not.toHaveBeenCalled();
  const input = screen.getByRole("combobox");
  fireEvent.focus(input);
  await waitFor(() => expect(searchIngredients).toHaveBeenCalledTimes(1));
  fireEvent.blur(input);
  await act(async () => { resolve([{ id: "1", name: "brašno" }]); });
  expect(screen.queryByRole("option")).not.toBeInTheDocument();
});

it("does not replace text following the caret within an ambiguous name", async () => {
  jest.mocked(searchIngredients).mockResolvedValue([{ id: "1", name: "brašno" }]);
  render(<Example initial="bra chopped" />);
  const input = screen.getByRole("combobox") as HTMLInputElement;
  fireEvent.focus(input);
  input.setSelectionRange(3, 3);
  fireEvent.select(input);
  expect(input).toHaveAttribute("aria-expanded", "false");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 300)); });
  expect(searchIngredients).not.toHaveBeenCalled();
  expect(input).toHaveValue("bra chopped");
});
