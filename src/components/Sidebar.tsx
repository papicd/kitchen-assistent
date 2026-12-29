"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "./Avatar";
import { Icon, IconName } from "./Icon";
import { getChatConversations, getNotifications } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTranslation } from "@/lib/useTranslation";
import styles from "./Sidebar.module.scss";

type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  badge?: number;
};

type NavSection = {
  id: string;
  title: string;
  items: NavItem[];
};

const COLLAPSED_STORAGE_KEY = "sidebarCollapsed";

function isActivePath(pathname: string, href: string) {
  if (href === "/") {
    return pathname === "/";
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

function formatBadge(count: number) {
  return count > 9 ? "9+" : String(count);
}

export function Sidebar() {
  const pathname = usePathname() ?? "/";
  const { user, token, isLoggedIn, logout } = useAuth();
  const { t } = useTranslation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const usernameSeed = String(user?.username ?? "").replace(/[^a-z0-9]/gi, "");
  const profileInitials = user ? usernameSeed.slice(0, 2).toUpperCase() || "MK" : "MK";

  useEffect(() => {
    setCollapsed(window.localStorage.getItem(COLLAPSED_STORAGE_KEY) === "1");
  }, []);

  useEffect(() => {
    document.documentElement.dataset.sidebar = collapsed ? "collapsed" : "expanded";
  }, [collapsed]);

  useEffect(() => {
    setMobileOpen(false);
    setAccountMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!token || !isLoggedIn) {
      setUnreadCount(0);
      setUnreadChatCount(0);
      return;
    }

    const refreshUnreadCount = () => {
      getNotifications(token)
        .then((response) => setUnreadCount(response.unreadCount))
        .catch(() => setUnreadCount(0));
    };

    const refreshChatCount = () => {
      getChatConversations(token)
        .then((response) => setUnreadChatCount(response.totalUnread))
        .catch(() => setUnreadChatCount(0));
    };

    refreshUnreadCount();
    refreshChatCount();
    window.addEventListener("notifications:changed", refreshUnreadCount);
    window.addEventListener("chat:changed", refreshChatCount);
    return () => {
      window.removeEventListener("notifications:changed", refreshUnreadCount);
      window.removeEventListener("chat:changed", refreshChatCount);
    };
  }, [isLoggedIn, token]);

  useEffect(() => {
    if (!accountMenuOpen) {
      return;
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (!accountMenuRef.current?.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAccountMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [accountMenuOpen]);

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileOpen]);

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    setAccountMenuOpen(false);
    window.localStorage.setItem(COLLAPSED_STORAGE_KEY, next ? "1" : "0");
  }

  const sections: NavSection[] = [
    {
      id: "discover",
      title: t("navDiscover"),
      items: [
        { href: "/", label: t("home"), icon: "home" },
        { href: "/recipes", label: t("recipes"), icon: "book" },
        { href: "/user-recipes", label: t("userRecipes"), icon: "book" },
        { href: "/find", label: t("findByIngredients"), icon: "search" },
      ],
    },
    ...(isLoggedIn
      ? [
          {
            id: "kitchen",
            title: t("navMyKitchen"),
            items: [
              { href: "/my-recipes", label: t("myRecipes"), icon: "bookmark" as const },
              { href: "/collections", label: t("collections"), icon: "folder" as const },
              { href: "/meal-planner", label: t("mealPlanner"), icon: "calendar" as const },
              { href: "/ingredients", label: t("ingredients"), icon: "list" as const },
            ],
          },
          {
            id: "inbox",
            title: t("navInbox"),
            items: [
              { href: "/notifications", label: t("notifications"), icon: "bell" as const, badge: unreadCount },
              { href: "/chat", label: t("chatTitle"), icon: "message" as const, badge: unreadChatCount },
            ],
          },
        ]
      : []),
    ...(isLoggedIn && user?.isAdmin
      ? [
          {
            id: "admin",
            title: t("navAdmin"),
            items: [
              { href: "/admin/users", label: t("adminPanel"), icon: "shield" as const },
              { href: "/admin/ingredients", label: t("ingredientReviewTitle"), icon: "shield" as const },
            ],
          },
        ]
      : []),
    {
      id: "more",
      title: t("navMore"),
      items: [{ href: "/contact", label: t("contact"), icon: "mail" }],
    },
  ];

  const totalUnread = unreadCount + unreadChatCount;
  const mobileItems: NavItem[] = isLoggedIn
    ? [
        { href: "/", label: t("home"), icon: "home" },
        { href: "/find", label: t("findByIngredients"), icon: "search" },
        { href: "/add-recipe", label: t("addRecipe"), icon: "plus" },
        { href: "/meal-planner", label: t("mealPlanner"), icon: "calendar" },
        { href: "/profile", label: t("profile"), icon: "user" },
      ]
    : [
        { href: "/", label: t("home"), icon: "home" },
        { href: "/recipes", label: t("recipes"), icon: "book" },
        { href: "/login", label: t("login"), icon: "login" },
        { href: "/signup", label: t("register"), icon: "userPlus" },
        { href: "/contact", label: t("contact"), icon: "mail" },
      ];

  return (
    <>
      <header className={styles.topbar}>
        <button
          className={styles.topbarIconButton}
          type="button"
          aria-label={t("toggleMenu")}
          aria-expanded={mobileOpen}
          aria-controls="app-sidebar"
          onClick={() => setMobileOpen(true)}
        >
          <Icon name="menu" size={22} />
          {totalUnread > 0 ? <span className={styles.topbarDot} aria-hidden="true" /> : null}
        </button>

        <Link href="/" className={styles.topbarBrand}>
          <span className={styles.brandMark}>
            <Icon name="chefHat" size={20} strokeWidth={2} />
          </span>
          <span>{t("appName")}</span>
        </Link>

        <div className={styles.topbarActions}>
          {isLoggedIn ? (
            <>
              <Link className={styles.topbarIconButton} href="/notifications" aria-label={t("notifications")}>
                <Icon name="bell" />
                {unreadCount > 0 ? <span className={styles.topbarBadge}>{formatBadge(unreadCount)}</span> : null}
              </Link>
              <Link className={styles.topbarIconButton} href="/chat" aria-label={t("chatTitle")}>
                <Icon name="message" />
                {unreadChatCount > 0 ? <span className={styles.topbarBadge}>{formatBadge(unreadChatCount)}</span> : null}
              </Link>
            </>
          ) : (
            <Link className={styles.topbarLogin} href="/login">
              {t("login")}
            </Link>
          )}
        </div>
      </header>

      <div
        className={`${styles.backdrop} ${mobileOpen ? styles.backdropVisible : ""}`}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      <aside
        id="app-sidebar"
        className={`${styles.sidebar} ${collapsed ? styles.collapsed : ""} ${mobileOpen ? styles.mobileOpen : ""}`}
        aria-label={t("mainNavigation")}
      >
        <div className={styles.brandRow}>
          <Link href="/" className={styles.brand} title={collapsed ? t("appName") : undefined}>
            <span className={styles.brandMark}>
              <Icon name="chefHat" size={22} strokeWidth={2} />
            </span>
            <span className={styles.brandText}>
              <strong>{t("appName")}</strong>
              <small>{t("sidebarTagline")}</small>
            </span>
          </Link>

          <button
            className={styles.mobileClose}
            type="button"
            aria-label={t("closeMenu")}
            onClick={() => setMobileOpen(false)}
          >
            <Icon name="close" />
          </button>
        </div>

        <button
          className={styles.collapseToggle}
          type="button"
          aria-label={collapsed ? t("expandSidebar") : t("collapseSidebar")}
          title={collapsed ? t("expandSidebar") : t("collapseSidebar")}
          aria-pressed={collapsed}
          onClick={toggleCollapsed}
        >
          <Icon name="chevronsLeft" size={16} strokeWidth={2} />
        </button>

        {isLoggedIn ? (
          <Link
            href="/add-recipe"
            className={`${styles.ctaButton} ${isActivePath(pathname, "/add-recipe") ? styles.ctaButtonActive : ""}`}
            title={collapsed ? t("addRecipe") : undefined}
            aria-label={t("addRecipe")}
            aria-current={isActivePath(pathname, "/add-recipe") ? "page" : undefined}
          >
            <Icon name="plus" size={18} strokeWidth={2.2} />
            <span className={styles.label}>{t("addRecipe")}</span>
          </Link>
        ) : null}

        <nav className={styles.nav}>
          {sections.map((section) => (
            <div key={section.id} className={styles.navSection}>
              <p className={styles.navSectionTitle}>{section.title}</p>
              <ul className={styles.navList}>
                {section.items.map((item) => {
                  const active = isActivePath(pathname, item.href);
                  const badge = item.badge ?? 0;

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className={`${styles.navLink} ${active ? styles.navLinkActive : ""}`}
                        aria-current={active ? "page" : undefined}
                        aria-label={badge > 0 ? `${item.label} (${badge})` : item.label}
                        title={collapsed ? item.label : undefined}
                      >
                        <span className={styles.navIcon}>
                          <Icon name={item.icon} />
                          {badge > 0 ? <span className={styles.navIconDot} aria-hidden="true" /> : null}
                        </span>
                        <span className={styles.label}>{item.label}</span>
                        {badge > 0 ? <span className={styles.navBadge}>{formatBadge(badge)}</span> : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className={styles.footer}>
          {isLoggedIn ? (
            <div className={styles.accountWrap} ref={accountMenuRef}>
              <div
                className={`${styles.accountMenu} ${accountMenuOpen ? styles.accountMenuOpen : ""}`}
                role="menu"
                aria-label={t("accountMenu")}
              >
                <div className={styles.accountMenuHeader}>
                  <strong>
                    {user?.firstName} {user?.lastName}
                  </strong>
                  <span>{user?.email}</span>
                </div>
                <Link className={styles.accountMenuItem} href="/profile" role="menuitem">
                  <Icon name="user" size={18} />
                  {t("profile")}
                </Link>
                {user?.isAdmin ? (
                  <Link className={styles.accountMenuItem} href="/admin/users" role="menuitem">
                    <Icon name="shield" size={18} />
                    {t("adminPanel")}
                  </Link>
                ) : null}
                <button
                  className={`${styles.accountMenuItem} ${styles.accountMenuLogout}`}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    setMobileOpen(false);
                    logout();
                  }}
                >
                  <Icon name="logout" size={18} />
                  {t("logout")}
                </button>
              </div>

              <button
                className={`${styles.accountTrigger} ${accountMenuOpen ? styles.accountTriggerOpen : ""}`}
                type="button"
                aria-label={t("accountMenu")}
                aria-haspopup="menu"
                aria-expanded={accountMenuOpen}
                title={collapsed ? `@${user?.username ?? ""}` : undefined}
                onClick={() => setAccountMenuOpen((value) => !value)}
              >
                <Avatar
                  name={user?.username ?? "User"}
                  avatarUrl={user?.avatarUrl}
                  className={styles.accountAvatar}
                  imageClassName={styles.accountAvatarImage}
                  fallbackText={profileInitials}
                />
                <span className={styles.accountText}>
                  <strong>
                    {user?.firstName} {user?.lastName}
                  </strong>
                  <span>@{user?.username}</span>
                </span>
                <span className={styles.accountChevron}>
                  <Icon name="chevronsUpDown" size={16} />
                </span>
              </button>
            </div>
          ) : (
            <div className={styles.guestCard}>
              <div className={styles.guestText}>
                <strong>{t("guestTitle")}</strong>
                <p>{t("guestDescription")}</p>
              </div>
              <Link
                className={`${styles.guestButton} ${styles.guestButtonPrimary}`}
                href="/signup"
                title={collapsed ? t("register") : undefined}
                aria-label={t("register")}
              >
                <Icon name="userPlus" size={18} />
                <span className={styles.label}>{t("register")}</span>
              </Link>
              <Link className={styles.guestButton} href="/login" title={collapsed ? t("login") : undefined} aria-label={t("login")}>
                <Icon name="login" size={18} />
                <span className={styles.label}>{t("login")}</span>
              </Link>
            </div>
          )}
        </div>
      </aside>

      <nav className={styles.mobileNav} aria-label={t("mainNavigation")}>
        {mobileItems.map((item) => {
          const active = isActivePath(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`${styles.mobileNavLink} ${active ? styles.mobileNavLinkActive : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <Icon name={item.icon} size={20} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
