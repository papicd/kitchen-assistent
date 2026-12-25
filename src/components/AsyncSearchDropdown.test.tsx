import { fireEvent, render, screen } from "@testing-library/react";
import { waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { AsyncSearchDropdown, SearchDropdownResult } from "./AsyncSearchDropdown";

const labels = {
  label: "New message", searchLabel: "Search users", searchPlaceholder: "Search",
  loadingLabel: "Loading", emptyLabel: "No users", errorLabel: "Failed",
  retryLabel: "Retry", loadMoreLabel: "Load more",
};

it("loads on each open, searches and selects a user with the keyboard", async () => {
  const loadOptions = jest.fn().mockResolvedValue({ items: [{ value: "1", label: "Ana Cook", description: "@ana" }], hasMore: false });
  const onSelect = jest.fn();
  const user = userEvent.setup();
  render(<AsyncSearchDropdown {...labels} loadOptions={loadOptions} onSelect={onSelect} />);
  expect(loadOptions).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "New message" }));
  await screen.findByRole("option", { name: /Ana Cook/ });
  expect(loadOptions).toHaveBeenCalledWith("", 1);
  const input = screen.getByRole("combobox", { name: "Search users" });
  await user.type(input, "ana");
  await waitFor(() => expect(loadOptions).toHaveBeenCalledWith("ana", 1));
  await screen.findByRole("option", { name: /Ana Cook/ });
  await user.keyboard("{ArrowDown}{Enter}");
  expect(onSelect).toHaveBeenCalledWith("1");
  await user.click(screen.getByRole("button", { name: "New message" }));
  await waitFor(() => expect(loadOptions.mock.calls.filter(([query]) => query === "")).toHaveLength(2));
});

it("ignores stale requests after changing the query", async () => {
  let resolveFirst!: (result: SearchDropdownResult) => void;
  const loadOptions = jest.fn()
    .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
    .mockResolvedValue({ items: [{ value: "2", label: "Bob" }], hasMore: false });
  const user = userEvent.setup();
  render(<AsyncSearchDropdown {...labels} loadOptions={loadOptions} onSelect={jest.fn()} />);
  await user.click(screen.getByRole("button", { name: "New message" }));
  await waitFor(() => expect(loadOptions).toHaveBeenCalledTimes(1));
  await user.type(screen.getByRole("combobox"), "bob");
  await screen.findByRole("option", { name: "Bob" });
  resolveFirst({ items: [{ value: "1", label: "Ana" }], hasMore: false });
  expect(screen.queryByRole("option", { name: "Ana" })).not.toBeInTheDocument();
});

it("loads additional pages and reports errors with retry", async () => {
  const loadOptions = jest.fn()
    .mockResolvedValueOnce({ items: [{ value: "1", label: "Ana" }], hasMore: true })
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ items: [{ value: "2", label: "Bob" }], hasMore: false });
  const user = userEvent.setup();
  render(<AsyncSearchDropdown {...labels} loadOptions={loadOptions} onSelect={jest.fn()} />);
  await user.click(screen.getByRole("button", { name: "New message" }));
  await user.click(await screen.findByRole("button", { name: "Load more" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Failed");
  await user.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByRole("option", { name: "Bob" })).toBeInTheDocument();
  expect(loadOptions).toHaveBeenNthCalledWith(2, "", 2);
  expect(loadOptions).toHaveBeenNthCalledWith(3, "", 1);
});

it("appends additional pages without losing earlier results", async () => {
  const loadOptions = jest.fn()
    .mockResolvedValueOnce({ items: [{ value: "1", label: "Ana" }], hasMore: true })
    .mockResolvedValueOnce({ items: [{ value: "2", label: "Bob" }], hasMore: false });
  const user = userEvent.setup();
  render(<AsyncSearchDropdown {...labels} loadOptions={loadOptions} onSelect={jest.fn()} />);
  await user.click(screen.getByRole("button", { name: "New message" }));
  await user.click(await screen.findByRole("button", { name: "Load more" }));
  expect(await screen.findByRole("option", { name: "Bob" })).toBeInTheDocument();
  expect(screen.getByRole("option", { name: "Ana" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
});

it("allows retry when the initial request fails", async () => {
  const loadOptions = jest.fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ items: [], hasMore: false });
  const user = userEvent.setup();
  render(<AsyncSearchDropdown {...labels} loadOptions={loadOptions} onSelect={jest.fn()} />);
  await user.click(screen.getByRole("button", { name: "New message" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Failed");
  await user.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByText("No users")).toBeInTheDocument();
});

it("closes on escape and restores focus", async () => {
  const user = userEvent.setup();
  render(<AsyncSearchDropdown {...labels} loadOptions={jest.fn().mockResolvedValue({ items: [], hasMore: false })} onSelect={jest.fn()} />);
  const button = screen.getByRole("button", { name: "New message" });
  await user.click(button);
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(button).toHaveFocus();
});

it("discards a response from a closed dropdown", async () => {
  let resolveFirst!: (result: SearchDropdownResult) => void;
  const loadOptions = jest.fn()
    .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
    .mockResolvedValueOnce({ items: [{ value: "2", label: "Bob" }], hasMore: false });
  const user = userEvent.setup();
  render(<AsyncSearchDropdown {...labels} loadOptions={loadOptions} onSelect={jest.fn()} />);
  const button = screen.getByRole("button", { name: "New message" });
  await user.click(button);
  await waitFor(() => expect(loadOptions).toHaveBeenCalledTimes(1));
  await user.keyboard("{Escape}");
  await user.click(button);
  await screen.findByRole("option", { name: "Bob" });
  resolveFirst({ items: [{ value: "1", label: "Ana" }], hasMore: false });
  expect(screen.queryByRole("option", { name: "Ana" })).not.toBeInTheDocument();
});
