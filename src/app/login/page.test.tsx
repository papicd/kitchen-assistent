import { act, fireEvent, render, screen } from "@testing-library/react";
import LoginPage from "./page";
import { login } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
jest.mock("@/lib/api", () => ({ login: jest.fn() }));
jest.mock("@/lib/auth", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/useTranslation", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const auth = { saveAuth: jest.fn(), showApiError: jest.fn(), showSuccess: jest.fn() };
let resolveLogin: (value: Awaited<ReturnType<typeof login>>) => void;
let rejectLogin: (error: Error) => void;

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useAuth).mockReturnValue(auth as unknown as ReturnType<typeof useAuth>);
  jest.mocked(login).mockReturnValue(new Promise((resolve, reject) => {
    resolveLogin = resolve;
    rejectLogin = reject;
  }));
  render(<LoginPage />);
  fireEvent.change(screen.getByLabelText("email"), { target: { value: "ana@example.test" } });
  fireEvent.change(screen.getByLabelText("password"), { target: { value: "secret" } });
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "loginButton" }));
});

it("shows the spinner during the request and gives the form back after a failure", async () => {
  expect(screen.getByRole("status")).toHaveTextContent("pleaseWait");
  expect(screen.getByRole("button", { name: "loginButton" })).toBeDisabled();
  await act(async () => rejectLogin(new Error("wrong password")));
  expect(auth.showApiError).toHaveBeenCalled();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "loginButton" })).toBeEnabled();
  expect(screen.getByLabelText("email")).toHaveValue("ana@example.test");
});

it("keeps the spinner after a successful login until the home page opens", async () => {
  await act(async () => resolveLogin({ token: "token" } as Awaited<ReturnType<typeof login>>));
  expect(push).toHaveBeenCalledWith("/");
  expect(screen.getByRole("status")).toBeInTheDocument();
});