import { render, screen } from "@testing-library/react";
import { PageSpinner } from "./PageSpinner";

jest.mock("../lib/useTranslation", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it("announces its label and hides the drawing from screen readers", () => {
  const { container, rerender } = render(<PageSpinner />);
  expect(screen.getByRole("status")).toHaveTextContent("loading");
  expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  rerender(<PageSpinner label="Loading recipes" />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading recipes");
});

it("covers its parent only in overlay mode", () => {
  const { container, rerender } = render(<PageSpinner />);
  expect(container.querySelector(".overlay")).not.toBeInTheDocument();
  rerender(<PageSpinner overlay />);
  expect(container.querySelector(".overlay")).toContainElement(screen.getByRole("status"));
});