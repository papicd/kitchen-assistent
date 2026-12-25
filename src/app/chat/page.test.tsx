import { render, screen } from "@testing-library/react";
import { waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import ChatPage from "./page";
import { getChatConversations, getChatRecipients } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
jest.mock("@/lib/api", () => ({ getChatConversations: jest.fn(), getChatRecipients: jest.fn() }));
jest.mock("@/lib/auth", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/useTranslation", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useAuth).mockReturnValue({
    token: "token", isLoggedIn: true, user: { id: "me" }, showApiError: jest.fn(),
  } as unknown as ReturnType<typeof useAuth>);
  jest.mocked(getChatConversations).mockResolvedValue({ conversations: [], totalUnread: 0 });
  jest.mocked(getChatRecipients).mockResolvedValue({
    items: [{ id: "other", firstName: "Ana", lastName: "Cook", username: "ana" }], hasMore: false,
  });
});

it("loads recipients only when opening new message and navigates to the selected conversation", async () => {
  const user = userEvent.setup();
  render(<ChatPage />);
  await screen.findByText("noConversations");
  expect(getChatRecipients).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "newMessage" }));
  await user.click(await screen.findByRole("option", { name: /Ana Cook/ }));
  expect(getChatRecipients).toHaveBeenCalledWith("token", "", 1);
  expect(push).toHaveBeenCalledWith("/chat/other");
});

it("shows conversation previews and unread metadata", async () => {
  jest.mocked(getChatConversations).mockResolvedValue({
    conversations: [{
      user: { id: "other", firstName: "Ana", lastName: "Cook", username: "ana" },
      lastMessage: { id: "msg", senderId: "me", recipientId: "other", text: "long message ".repeat(200), isRead: false, createdAt: "2026-01-01T10:00:00Z" },
      unreadCount: 2,
    }], totalUnread: 2,
  });
  render(<ChatPage />);
  const link = await screen.findByRole("link", { name: /Ana Cook/ });
  expect(link).toHaveAttribute("href", "/chat/other");
  await waitFor(() => expect(link).toHaveTextContent("you: long message"));
  expect(link).toHaveTextContent("2");
});

it("does not load recipients or show messaging controls for guests", () => {
  jest.mocked(useAuth).mockReturnValue({
    token: null, isLoggedIn: false, user: null, showApiError: jest.fn(),
  } as unknown as ReturnType<typeof useAuth>);
  render(<ChatPage />);
  expect(screen.getByText("chatNotAvailable")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "newMessage" })).not.toBeInTheDocument();
  expect(getChatRecipients).not.toHaveBeenCalled();
});
