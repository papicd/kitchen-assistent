"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "../../../components/Avatar";
import { Icon } from "../../../components/Icon";
import { PageSpinner } from "../../../components/PageSpinner";
import { getChatConversation, sendChatMessage } from "../../../lib/api";
import { useAuth } from "../../../lib/auth";
import { ChatMessage, ChatUser } from "../../../lib/types";
import { useTranslation } from "../../../lib/useTranslation";
import pageStyles from "../../page.module.scss";
import styles from "../chat.module.scss";

function formatMessageTime(dateStr: string) {
  return new Date(dateStr).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ConversationPage() {
  const params = useParams<{ userId: string | string[] }>();
  const { token, isLoggedIn, authLoading, user, showApiError } = useAuth();
  const { t } = useTranslation();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [otherUser, setOtherUser] = useState<ChatUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const latestMessageIdRef = useRef<string | null>(null);

  const otherUserId = Array.isArray(params.userId)
    ? (params.userId[0] ?? "")
    : (params.userId ?? "");

  function scrollToBottom(behavior: ScrollBehavior = "smooth") {
    bottomRef.current?.scrollIntoView({ behavior });
  }

  useEffect(() => {
    if (authLoading) return;
    if (!token || !isLoggedIn || !otherUserId) {
      setLoading(false);
      return;
    }

    getChatConversation(otherUserId, token)
      .then((res) => {
        setMessages(res.messages);
        setOtherUser(res.otherUser);
        if (res.messages.length > 0) {
          latestMessageIdRef.current = res.messages[res.messages.length - 1].id;
        }
        window.dispatchEvent(new Event("chat:changed"));
      })
      .catch((err) => showApiError(err, t("cannotLoadMessages")))
      .finally(() => {
        setLoading(false);
        setTimeout(() => scrollToBottom("auto"), 50);
      });
  }, [authLoading, isLoggedIn, otherUserId, showApiError, t, token]);

  // Poll for new messages every 4 seconds
  useEffect(() => {
    if (!token || !isLoggedIn || !otherUserId) return;

    const interval = setInterval(() => {
      getChatConversation(otherUserId, token)
        .then((res) => {
          const latest = res.messages[res.messages.length - 1];
          if (latest && latest.id !== latestMessageIdRef.current) {
            latestMessageIdRef.current = latest.id;
            setMessages(res.messages);
            window.dispatchEvent(new Event("chat:changed"));
            setTimeout(() => scrollToBottom("smooth"), 50);
          }
        })
        .catch(() => {});
    }, 4000);

    return () => clearInterval(interval);
  }, [isLoggedIn, otherUserId, token]);

  // Scroll to bottom when messages load
  useEffect(() => {
    if (!loading && messages.length > 0) {
      scrollToBottom("auto");
    }
  }, [loading]);

  async function handleSend() {
    if (!token || !otherUserId || !text.trim() || sending) return;

    const optimisticMsg: ChatMessage = {
      id: `optimistic-${Date.now()}`,
      senderId: user!.id,
      recipientId: otherUserId,
      text: text.trim(),
      isRead: false,
      createdAt: new Date().toISOString(),
    };

    setText("");
    setSending(true);
    setMessages((prev) => [...prev, optimisticMsg]);
    setTimeout(() => scrollToBottom("smooth"), 50);

    try {
      const saved = await sendChatMessage(otherUserId, optimisticMsg.text, token);
      latestMessageIdRef.current = saved.id;
      setMessages((prev) =>
        prev.map((m) => (m.id === optimisticMsg.id ? saved : m)),
      );
      window.dispatchEvent(new Event("chat:changed"));
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticMsg.id));
      setText(optimisticMsg.text);
      showApiError(err, t("messageSendFailed"));
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  if (!authLoading && !isLoggedIn) {
    return (
      <main className={pageStyles.page}>
        <section className={pageStyles.card}>
          <h1>{t("chatNotAvailable")}</h1>
          <div className={pageStyles.actions}>
            <Link href="/login">{t("login")}</Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className={pageStyles.page}>
      <Link href="/chat" className={styles.backLink}>
        <Icon name="arrowLeft" size={18} />
        {t("backToChat")}
      </Link>

      {loading ? (
        <PageSpinner label={t("loadingMessages")} />
      ) : (
        <div className={styles.chatLayout}>
          {otherUser ? (
            <div className={styles.chatHeader}>
              <Avatar name={otherUser.username} avatarUrl={otherUser.avatarUrl} className={styles.chatHeaderAvatar} />
              <div className={styles.chatHeaderInfo}>
                <strong>
                  {otherUser.firstName} {otherUser.lastName}
                </strong>
                <span>@{otherUser.username}</span>
              </div>
              <Link href={`/profile/${otherUser.id}`} className={styles.profileButton}>
                <Icon name="user" size={16} />
                {t("viewUserProfile")}
              </Link>
            </div>
          ) : null}

          <div className={styles.chatMessages}>
            {messages.length === 0 ? (
              <div className={styles.emptyChat}>{t("noMessages")}</div>
            ) : (
              messages.map((msg) => {
                const isOwn = msg.senderId === user?.id;
                return (
                  <div
                    key={msg.id}
                    className={`${styles.messageBubbleWrap} ${isOwn ? styles.messageBubbleWrapOwn : styles.messageBubbleWrapOther}`}
                  >
                    <div
                      className={`${styles.messageBubble} ${isOwn ? styles.messageBubbleOwn : styles.messageBubbleOther}`}
                    >
                      {msg.text}
                    </div>
                    <span className={styles.messageMeta}>
                      {formatMessageTime(msg.createdAt)}
                      {isOwn ? (msg.isRead ? " · ✓✓" : " · ✓") : ""}
                    </span>
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          <div className={styles.chatFooter}>
            <textarea
              ref={inputRef}
              className={styles.chatInput}
              placeholder={t("messagePlaceholder")}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={1}
              disabled={sending}
            />
            <button
              type="button"
              className={styles.sendButton}
              onClick={handleSend}
              disabled={sending || !text.trim()}
            >
              <Icon name="send" size={18} />
              {sending ? "…" : t("sendMessage")}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}


