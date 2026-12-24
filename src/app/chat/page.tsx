"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar } from "../../components/Avatar";
import { PageSpinner } from "../../components/PageSpinner";
import { getChatConversations } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { ChatConversation } from "../../lib/types";
import { useTranslation } from "../../lib/useTranslation";
import pageStyles from "../page.module.scss";
import styles from "./chat.module.scss";

function formatTime(dateStr: string) {
  const date = new Date(dateStr);
  const now = new Date();
  const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  if (diffDays < 7) {
    return date.toLocaleDateString([], { weekday: "short" });
  }
  return date.toLocaleDateString([], { day: "numeric", month: "short" });
}

export default function ChatPage() {
  const { token, isLoggedIn, user, showApiError } = useAuth();
  const { t } = useTranslation();
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token || !isLoggedIn) {
      setLoading(false);
      return;
    }

    getChatConversations(token)
      .then((res) => setConversations(res.conversations))
      .catch((err) => showApiError(err, t("cannotLoadConversations")))
      .finally(() => setLoading(false));
  }, [isLoggedIn, showApiError, t, token]);

  if (!isLoggedIn) {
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
      <header className={pageStyles.pageHeader}>
        <div>
          <h1>{t("chatTitle")}</h1>
          <p>{t("chatDescription")}</p>
        </div>
      </header>

      <section className={pageStyles.card}>
        {loading ? (
          <PageSpinner label={t("loadingConversations")} />
        ) : conversations.length === 0 ? (
          <p className={pageStyles.muted}>{t("noConversations")}</p>
        ) : (
          <div className={styles.conversationList}>
            {conversations.map((conv) => {
              const isOwn = conv.lastMessage.senderId === user?.id;
              const preview = isOwn
                ? `${t("you")}: ${conv.lastMessage.text}`
                : conv.lastMessage.text;
              const hasUnread = conv.unreadCount > 0;

              return (
                <Link
                  key={conv.user.id}
                  href={`/chat/${conv.user.id}`}
                  className={`${styles.conversationItem} ${hasUnread ? styles.conversationItemUnread : ""}`}
                >
                  <Avatar
                    name={conv.user.username}
                    avatarUrl={conv.user.avatarUrl}
                    className={styles.conversationAvatar}
                  />
                  <div className={styles.conversationBody}>
                    <p className={styles.conversationName}>
                      {conv.user.firstName} {conv.user.lastName}
                      <span className={styles.conversationUsername}>
                        @{conv.user.username}
                      </span>
                    </p>
                    <p className={`${styles.conversationPreview} ${hasUnread ? styles.conversationPreviewUnread : ""}`}>
                      {preview}
                    </p>
                  </div>
                  <div className={styles.conversationMeta}>
                    <span className={styles.conversationTime}>
                      {formatTime(conv.lastMessage.createdAt)}
                    </span>
                    {hasUnread ? (
                      <span className={styles.unreadBadge}>
                        {conv.unreadCount > 9 ? "9+" : conv.unreadCount}
                      </span>
                    ) : null}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}



