import { fireEvent, render, screen } from "@testing-library/react";
import { Dropdown } from "./Dropdown";

const options = [
  { value: "one", label: "Dinner" },
  { value: "disabled", label: "Unavailable", disabled: true },
  { value: "two", label: "Lunch" },
  { value: "create", label: "Create collection", action: true },
];

it("supports keyboard navigation, selection and escape", () => {
  const onChange = jest.fn();
  render(<Dropdown label="Collections" placeholder="Choose" value="one" options={options} onChange={onChange} />);
  const trigger = screen.getByRole("combobox", { name: "Collections" });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  expect(trigger).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("option", { name: "Dinner" })).toHaveAttribute("aria-selected", "true");
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  expect(trigger).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { name: "Lunch" }).id);
  fireEvent.keyDown(trigger, { key: "Enter" });
  expect(onChange).toHaveBeenCalledWith("two");
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  fireEvent.keyDown(trigger, { key: "Escape" });
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  expect(onChange).toHaveBeenCalledTimes(1);
});

it("closes on outside interaction and does not open when disabled", () => {
  const onChange = jest.fn();
  const { rerender } = render(<><Dropdown label="Collections" placeholder="Choose" value="" options={options} onChange={onChange} /><button>Outside</button></>);
  const trigger = screen.getByRole("combobox");
  fireEvent.click(trigger);
  fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  rerender(<Dropdown label="Collections" placeholder="Choose" value="" options={options} onChange={onChange} disabled />);
  fireEvent.click(screen.getByRole("combobox"));
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
});

it("closes when disabled while open and stays closed when re-enabled", () => {
  const props = { label: "Collections", placeholder: "Choose", value: "", options, onChange: jest.fn() };
  const { rerender } = render(<Dropdown {...props} />);
  fireEvent.click(screen.getByRole("combobox"));
  rerender(<Dropdown {...props} disabled />);
  rerender(<Dropdown {...props} />);
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
});

it("supports typeahead and opens above the trigger when space below is limited", () => {
  render(<Dropdown label="Collections" placeholder="Choose" value="" options={options} onChange={jest.fn()} />);
  const trigger = screen.getByRole("combobox");
  jest.spyOn(trigger, "getBoundingClientRect").mockReturnValue({
    top: 700, bottom: 740, left: 20, right: 220, width: 200, height: 40, x: 20, y: 700, toJSON: () => ({}),
  });

  fireEvent.keyDown(trigger, { key: "l" });
  expect(trigger).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { name: "Lunch" }).id);
  expect(screen.getByRole("listbox")).toHaveStyle({ bottom: `${window.innerHeight - 700 + 6}px`, width: "200px" });
});

it("calls onOpen once for each mouse, keyboard, and typeahead opening", () => {
  const onOpen = jest.fn();
  render(<Dropdown label="Collections" placeholder="Choose" value="" options={options} onChange={jest.fn()} onOpen={onOpen} />);
  const trigger = screen.getByRole("combobox");
  fireEvent.click(trigger);
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  expect(onOpen).toHaveBeenCalledTimes(1);
  fireEvent.click(trigger);
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  fireEvent.keyDown(trigger, { key: "Escape" });
  fireEvent.keyDown(trigger, { key: "l" });
  expect(onOpen).toHaveBeenCalledTimes(3);
});

it("navigates from no active option after asynchronous options arrive", () => {
  const onChange = jest.fn();
  const props = { label: "Collections", placeholder: "Choose", value: "", onChange };
  const { rerender } = render(<Dropdown {...props} options={[]} />);
  const trigger = screen.getByRole("combobox");
  fireEvent.click(trigger);
  rerender(<Dropdown {...props} options={options} />);
  expect(trigger).not.toHaveAttribute("aria-activedescendant");
  fireEvent.keyDown(trigger, { key: "ArrowUp" });
  expect(trigger).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { name: "Create collection" }).id);
  fireEvent.keyDown(trigger, { key: "Enter" });
  expect(onChange).toHaveBeenCalledWith("create");
});

it("tracks the active option by value as async results reorder or remove options", () => {
  const onChange = jest.fn();
  const props = { label: "Collections", placeholder: "Choose", value: "", onChange };
  const { rerender } = render(<Dropdown {...props} options={[options[3]]} />);
  const trigger = screen.getByRole("combobox");
  fireEvent.click(trigger);
  rerender(<Dropdown {...props} options={options} />);
  expect(trigger).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { name: "Create collection" }).id);
  fireEvent.keyDown(trigger, { key: "Enter" });
  expect(onChange).toHaveBeenCalledWith("create");
  fireEvent.click(trigger);
  rerender(<Dropdown {...props} options={[options[1], options[2]]} />);
  expect(trigger).not.toHaveAttribute("aria-activedescendant");
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  expect(trigger).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { name: "Lunch" }).id);
});
