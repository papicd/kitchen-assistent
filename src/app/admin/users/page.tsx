"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { ConfirmDialog } from "../../../components/ConfirmDialog";
import { PageSpinner } from "../../../components/PageSpinner";
import {
  createRecipeType,
  deleteRecipeComment,
  deleteRecipeType,
  getAdminStats,
  getAdminComments,
  getAuditLog,
  getRecipeTypes,
  getUsers,
  updateRecipeType,
  updateUserAdmin,
  updateUserRecommendation,
} from "../../../lib/api";
import { useAuth } from "../../../lib/auth";
import { useTranslation } from "../../../lib/useTranslation";
import { AdminComment, AdminStats, AdminUser, AuditLogEntry, RecipeType } from "../../../lib/types";
import pageStyles from "../../page.module.scss";
import { IngredientTypesTab } from "./IngredientTypesTab";
import styles from "./page.module.scss";

const USERS_PAGE_SIZE = 10;
const AUDIT_PAGE_SIZE = 20;
const AUDIT_PREVIEW_LIMIT = 5;

type AdminTab = "stats" | "users" | "types" | "ingredientTypes" | "audit" | "comments";

type AdminConfirm = {
  user: AdminUser;
  nextValue: boolean;
};

type TypeDeleteConfirm = {
  type: RecipeType;
};

export default function AdminUsersPage() {
  const { user, token, isLoggedIn, authLoading, showApiError, showSuccess } = useAuth();
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<AdminTab>("stats");

  // ── Users tab ──────────────────────────────────────────────────
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAdminId, setBusyAdminId] = useState<string | null>(null);
  const [usersError, setUsersError] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [userQuery, setUserQuery] = useState("");
  const [userPage, setUserPage] = useState(1);
  const [userTotal, setUserTotal] = useState(0);
  const [userTotalPages, setUserTotalPages] = useState(1);
  const [adminConfirm, setAdminConfirm] = useState<AdminConfirm | null>(null);

  // ── Recipe types tab ───────────────────────────────────────────
  const [recipeTypes, setRecipeTypes] = useState<RecipeType[]>([]);
  const [loadingTypes, setLoadingTypes] = useState(true);
  const [typesError, setTypesError] = useState("");
  const [creatingType, setCreatingType] = useState(false);
  const [newTypeName, setNewTypeName] = useState("");
  const [newTypeDescription, setNewTypeDescription] = useState("");
  const [newTypeColor, setNewTypeColor] = useState("#22C55E");
  const [editingTypeId, setEditingTypeId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editColor, setEditColor] = useState("#22C55E");
  const [savingTypeId, setSavingTypeId] = useState<string | null>(null);
  const [typeDeleteConfirm, setTypeDeleteConfirm] = useState<TypeDeleteConfirm | null>(null);
  const [deletingTypeId, setDeletingTypeId] = useState<string | null>(null);

  // ── Stats tab ──────────────────────────────────────────────────
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [statsError, setStatsError] = useState("");

  // ── Audit tab ──────────────────────────────────────────────────
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(true);
  const [auditError, setAuditError] = useState("");
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotalPages, setAuditTotalPages] = useState(1);
  const [auditPreview, setAuditPreview] = useState<AuditLogEntry[]>([]);
  const [loadingAuditPreview, setLoadingAuditPreview] = useState(true);
  const [auditPreviewError, setAuditPreviewError] = useState("");
  const [comments, setComments] = useState<AdminComment[]>([]);
  const [commentsRequest, setCommentsRequest] = useState({ page: 1, silent: false });
  const [commentsTotalPages, setCommentsTotalPages] = useState(1);
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [commentsError, setCommentsError] = useState("");
  const [commentToDelete, setCommentToDelete] = useState<AdminComment | null>(null);
  const [deletingComment, setDeletingComment] = useState(false);
  const commentsPage = commentsRequest.page;

  // ── Load users ─────────────────────────────────────────────────
  useEffect(() => {
    if (!token || !user?.isAdmin || activeTab !== "users") return;

    setLoadingUsers(true);
    setUsersError("");

    getUsers(token, { query: userQuery || undefined, page: userPage, limit: USERS_PAGE_SIZE })
      .then((response) => {
        setUsers(response.items);
        setUserTotal(response.total);
        setUserPage(response.page);
        setUserTotalPages(response.totalPages);
      })
      .catch((err) => {
        setUsersError(err instanceof Error ? err.message : t("cannotLoadUsers"));
        showApiError(err, t("cannotLoadUsers"));
      })
      .finally(() => setLoadingUsers(false));
  }, [activeTab, showApiError, token, user?.isAdmin, userPage, userQuery, t]);

  // ── Load recipe types ──────────────────────────────────────────
  useEffect(() => {
    if (!token || !user?.isAdmin || activeTab !== "types") return;

    setLoadingTypes(true);
    setTypesError("");

    getRecipeTypes()
      .then(setRecipeTypes)
      .catch((err) => {
        setTypesError(err instanceof Error ? err.message : t("cannotLoadRecipeTypes"));
        showApiError(err, t("cannotLoadRecipeTypes"));
      })
      .finally(() => setLoadingTypes(false));
  }, [activeTab, showApiError, token, user?.isAdmin, t]);

  useEffect(() => {
    if (!token || !user?.isSuperAdmin || activeTab !== "comments") return;
    let active = true;
    setCommentsLoading(!commentsRequest.silent);
    setCommentsError("");
    getAdminComments(token, { page: commentsRequest.page, limit: 20 })
      .then((response) => {
        if (active) { setComments(response.items); setCommentsTotalPages(response.totalPages); }
      })
      .catch((error) => {
        if (active) { setCommentsError(t("adminCommentsError")); showApiError(error, t("adminCommentsError")); }
      })
      .finally(() => { if (active) setCommentsLoading(false); });
    return () => { active = false; };
  }, [activeTab, commentsRequest, showApiError, t, token, user?.isSuperAdmin]);

  // ── Load stats ─────────────────────────────────────────────────
  useEffect(() => {
    if (!token || !user?.isAdmin || activeTab !== "stats") return;

    setLoadingStats(true);
    setStatsError("");

    getAdminStats(token)
      .then(setStats)
      .catch((err) => {
        setStatsError(err instanceof Error ? err.message : t("statsLoadFailed"));
        showApiError(err, t("statsLoadFailed"));
      })
      .finally(() => setLoadingStats(false));
  }, [activeTab, showApiError, token, user?.isAdmin, t]);

  // ── Load audit log ─────────────────────────────────────────────
  useEffect(() => {
    if (!token || !user?.isAdmin || activeTab !== "audit") return;

    setLoadingAudit(true);
    setAuditError("");

    getAuditLog(token, { page: auditPage, limit: AUDIT_PAGE_SIZE })
      .then((response) => {
        setAuditLogs(response.items);
        setAuditPage(response.page);
        setAuditTotalPages(response.totalPages);
      })
      .catch((err) => {
        setAuditError(err instanceof Error ? err.message : t("cannotLoadAuditLog"));
        showApiError(err, t("cannotLoadAuditLog"));
      })
      .finally(() => setLoadingAudit(false));
  }, [activeTab, showApiError, token, user?.isAdmin, auditPage, t]);

  // ── Load compact audit preview for the stats tab ───────────────
  useEffect(() => {
    if (!token || !user?.isAdmin || activeTab !== "stats") return;

    setLoadingAuditPreview(true);
    setAuditPreviewError("");

    getAuditLog(token, { page: 1, limit: AUDIT_PREVIEW_LIMIT })
      .then((response) => {
        setAuditPreview(response.items);
      })
      .catch((err) => {
        setAuditPreviewError(err instanceof Error ? err.message : t("cannotLoadAuditLog"));
        showApiError(err, t("cannotLoadAuditLog"));
      })
      .finally(() => setLoadingAuditPreview(false));
  }, [activeTab, showApiError, token, user?.isAdmin, t]);

  // ── User action handlers ───────────────────────────────────────
  async function confirmToggleAdmin() {
    if (!token || !adminConfirm) return;
    const { user: target, nextValue } = adminConfirm;
    setAdminConfirm(null);

    setBusyAdminId(target.id);
    try {
      const updated = await updateUserAdmin(target.id, nextValue, token);
      setUsers((prev) => prev.map((entry) => (entry.id === updated.id ? { ...entry, ...updated } : entry)));
      showSuccess(t("adminUpdatedSuccess"));
    } catch (err) {
      showApiError(err, t("updateAdminFailed"));
    } finally {
      setBusyAdminId(null);
    }
  }

  async function toggleRecommendation(target: AdminUser) {
    if (!token) return;

    setBusyId(target.id);
    try {
      const updated = await updateUserRecommendation(target.id, !target.isRecommended, token);
      setUsers((prev) => prev.map((entry) => (entry.id === updated.id ? { ...entry, ...updated } : entry)));
      showSuccess(t("recommendationUpdatedSuccess"));
    } catch (err) {
      showApiError(err, t("updateRecommendationFailed"));
    } finally {
      setBusyId(null);
    }
  }

  // ── Recipe type handlers ───────────────────────────────────────
  async function handleTypeCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;

    setCreatingType(true);
    setTypesError("");

    try {
      const created = await createRecipeType(
        {
          name: newTypeName,
          ...(newTypeDescription.trim() ? { description: newTypeDescription.trim() } : {}),
          color: newTypeColor,
        },
        token,
      );
      setRecipeTypes((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setNewTypeName("");
      setNewTypeDescription("");
      showSuccess(t("recipeTypeCreated"));
    } catch (err) {
      showApiError(err, t("cannotCreateRecipeType"));
    } finally {
      setCreatingType(false);
    }
  }

  function startEditType(type: RecipeType) {
    setEditingTypeId(type.id);
    setEditName(type.name);
    setEditDescription(type.description ?? "");
    setEditColor(type.color);
  }

  function cancelEditType() {
    setEditingTypeId(null);
    setEditDescription("");
  }

  async function saveEditType(id: string) {
    if (!token) return;

    setSavingTypeId(id);
    try {
      const updated = await updateRecipeType(
        id,
        {
          name: editName,
          ...(editDescription.trim() ? { description: editDescription.trim() } : {}),
          color: editColor,
        },
        token,
      );
      setRecipeTypes((prev) =>
        prev.map((t) => (t.id === updated.id ? updated : t)).sort((a, b) => a.name.localeCompare(b.name)),
      );
      setEditingTypeId(null);
      showSuccess(t("recipeTypeUpdated"));
    } catch (err) {
      showApiError(err, t("cannotUpdateRecipeType"));
    } finally {
      setSavingTypeId(null);
    }
  }

  async function confirmDeleteType() {
    if (!token || !typeDeleteConfirm) return;
    const { type } = typeDeleteConfirm;
    setTypeDeleteConfirm(null);

    setDeletingTypeId(type.id);
    try {
      await deleteRecipeType(type.id, token);
      setRecipeTypes((prev) => prev.filter((t) => t.id !== type.id));
      showSuccess(t("recipeTypeDeleted"));
    } catch (err) {
      showApiError(err, t("cannotDeleteRecipeType"));
    } finally {
      setDeletingTypeId(null);
    }
  }

  // ── Comment handlers ───────────────────────────────────────────
  function goToCommentsPage(page: number) {
    setCommentsRequest({ page, silent: false });
  }

  async function confirmDeleteComment() {
    if (!token || !commentToDelete) return;

    setDeletingComment(true);
    try {
      await deleteRecipeComment(commentToDelete.recipe.id, commentToDelete.id, token);
      const remaining = comments.filter((comment) => comment !== commentToDelete);
      setComments(remaining);
      if (remaining.length === 0 && commentsPage > 1) {
        goToCommentsPage(commentsPage - 1);
      } else {
        // The next page's first comment moves up here; load it without collapsing the list into a spinner.
        setCommentsRequest({ page: commentsPage, silent: true });
      }
      showSuccess(t("commentDeletedSuccess"));
    } catch (err) {
      showApiError(err, t("deleteError"));
    } finally {
      setCommentToDelete(null);
      setDeletingComment(false);
    }
  }

  // ── User search handlers ───────────────────────────────────────
  function submitUserSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setUserPage(1);
    setUserQuery(searchInput.trim());
  }

  function clearUserSearch() {
    setSearchInput("");
    setUserQuery("");
    setUserPage(1);
  }

  function formatAuditAction(action: string) {
    const map: Record<string, string> = {
      set_admin: t("auditActionSetAdmin"),
      remove_admin: t("auditActionRemoveAdmin"),
      set_recommended: t("auditActionSetRecommended"),
      remove_recommended: t("auditActionRemoveRecommended"),
      create_recipe_type: t("auditActionCreateRecipeType"),
      update_recipe_type: t("auditActionUpdateRecipeType"),
      delete_recipe_type: t("auditActionDeleteRecipeType"),
      create_ingredient_type: t("auditActionCreateIngredientType"),
      update_ingredient_type: t("auditActionUpdateIngredientType"),
      delete_ingredient_type: t("auditActionDeleteIngredientType"),
      create_ingredient: t("auditActionCreateIngredient"),
      update_ingredient: t("auditActionUpdateIngredient"),
      delete_ingredient: t("auditActionDeleteIngredient"),
      delete_comment: t("auditActionDeleteComment"),
    };
    return map[action] ?? action;
  }

  function formatDate(dateStr: string) {
    try {
      return new Date(dateStr).toLocaleString();
    } catch {
      return dateStr;
    }
  }

  // ── Auth guards ────────────────────────────────────────────────
  if (!authLoading && !isLoggedIn) {
    return (
      <main className={pageStyles.page}>
        <section className={pageStyles.card}>
          <h1>{t("adminRequired")}</h1>
          <div className={pageStyles.actions}>
            <Link href="/login">{t("login")}</Link>
          </div>
        </section>
      </main>
    );
  }

  if (!authLoading && !user?.isAdmin) {
    return (
      <main className={pageStyles.page}>
        <section className={pageStyles.card}>
          <h1>{t("adminOnly")}</h1>
          <div className={pageStyles.actions}>
            <Link href="/">{t("backToHome")}</Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className={pageStyles.page}>
      {/* Confirm dialogs */}
      {adminConfirm ? (
        <ConfirmDialog
          title={t("confirmAdminTitle")}
          description={
            adminConfirm.nextValue
              ? t("confirmAdminAssign", { username: adminConfirm.user.username })
              : t("confirmAdminRemove", { username: adminConfirm.user.username })
          }
          confirmLabel={t("confirmAdminAction")}
          loading={busyAdminId === adminConfirm.user.id}
          onConfirm={confirmToggleAdmin}
          onCancel={() => setAdminConfirm(null)}
        />
      ) : null}

      {typeDeleteConfirm ? (
        <ConfirmDialog
          title={t("deleteRecipeTypeTitle")}
          description={t("deleteRecipeTypeConfirm", { name: typeDeleteConfirm.type.name })}
          confirmLabel={t("delete")}
          loading={deletingTypeId === typeDeleteConfirm.type.id}
          onConfirm={confirmDeleteType}
          onCancel={() => setTypeDeleteConfirm(null)}
        />
      ) : null}

      {commentToDelete ? (
        <ConfirmDialog
          title={t("deleteComment")}
          description={t("deleteCommentConfirm")}
          loading={deletingComment}
          onConfirm={confirmDeleteComment}
          onCancel={() => { if (!deletingComment) setCommentToDelete(null); }}
        />
      ) : null}

      <header className={pageStyles.pageHeader}>
        <div>
          <h1>{t("adminPanel")}</h1>
          <p>{t("adminPanelDescription")}</p>
        </div>
      </header>

      <section className={pageStyles.card}>
        {/* ── Tabs ──────────────────────────────────────────────── */}
        <div className={styles.tabs}>
          {(["stats", "users", "types", "ingredientTypes", "audit", ...(user?.isSuperAdmin ? ["comments" as const] : [])] as AdminTab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              className={`${styles.tabBtn} ${activeTab === tab ? styles.tabBtnActive : ""}`}
              onClick={() => setActiveTab(tab)}
            >
              {tab === "stats" ? t("adminStatsTab") : null}
              {tab === "users" ? t("adminUsersTab") : null}
              {tab === "types" ? t("adminRecipeTypesTab") : null}
              {tab === "ingredientTypes" ? t("adminIngredientTypesTab") : null}
              {tab === "audit" ? t("adminAuditTab") : null}
              {tab === "comments" ? t("adminCommentsTab") : null}
            </button>
          ))}
        </div>

        {/* ── Stats tab ─────────────────────────────────────────── */}
        {activeTab === "stats" ? (
          <div className={styles.tabPanel}>
            {loadingStats ? <PageSpinner label={t("loadingStats")} /> : null}
            {statsError && !loadingStats ? <p className={pageStyles.error}>{statsError}</p> : null}

            {stats && !loadingStats ? (
              <>
                <div className={styles.statsGrid}>
                  <div className={styles.statCard}>
                    <p className={styles.statValue}>{stats.totalUsers}</p>
                    <p className={styles.statLabel}>{t("statsTotalUsers")}</p>
                    {stats.newUsersThisWeek > 0 ? (
                      <p className={styles.statDelta}>{t("statsNewThisWeek", { count: stats.newUsersThisWeek })}</p>
                    ) : null}
                  </div>
                  <div className={styles.statCard}>
                    <p className={styles.statValue}>{stats.totalRecipes}</p>
                    <p className={styles.statLabel}>{t("statsTotalRecipes")}</p>
                    {stats.newRecipesThisWeek > 0 ? (
                      <p className={styles.statDelta}>{t("statsNewThisWeek", { count: stats.newRecipesThisWeek })}</p>
                    ) : null}
                  </div>
                  <div className={styles.statCard}>
                    <p className={styles.statValue}>{stats.adminUsers}</p>
                    <p className={styles.statLabel}>{t("statsAdminUsers")}</p>
                  </div>
                  <div className={styles.statCard}>
                    <p className={styles.statValue}>{stats.recommendedUsers}</p>
                    <p className={styles.statLabel}>{t("statsRecommendedUsers")}</p>
                  </div>
                </div>

                <div className={styles.auditPreviewSection}>
                  <div className={styles.auditPreviewHeader}>
                    <h2>{t("adminAuditTab")}</h2>
                    <button type="button" className={styles.secondary} onClick={() => setActiveTab("audit")}>
                      {t("open")} {t("adminAuditTab")}
                    </button>
                  </div>

                  {loadingAuditPreview ? <PageSpinner label={t("loadingAuditLogs")} /> : null}
                  {auditPreviewError && !loadingAuditPreview ? <p className={pageStyles.error}>{auditPreviewError}</p> : null}

                  {!loadingAuditPreview && auditPreview.length === 0 ? (
                    <p className={pageStyles.muted}>{t("noAuditLogs")}</p>
                  ) : null}

                  {!loadingAuditPreview && auditPreview.length > 0 ? (
                    <div className={styles.auditTable}>
                      <div className={styles.auditHeader}>
                        <span>{t("auditTime")}</span>
                        <span>{t("auditAdmin")}</span>
                        <span>{t("auditAction")}</span>
                        <span>{t("auditTarget")}</span>
                      </div>
                      {auditPreview.map((entry) => (
                        <div key={entry.id} className={styles.auditRow}>
                          <span className={styles.auditTime}>{formatDate(entry.createdAt)}</span>
                          <span className={styles.auditAdminName}>@{entry.adminUsername}</span>
                          <span className={styles.auditActionCell}>{formatAuditAction(entry.action)}</span>
                          <span className={pageStyles.muted}>{entry.targetName ?? "-"}</span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              </>
            ) : null}
          </div>
        ) : null}

        {/* ── Users tab ─────────────────────────────────────────── */}
        {activeTab === "users" ? (
          <div className={styles.tabPanel}>
            <form className={styles.searchBar} onSubmit={submitUserSearch}>
              <label htmlFor="adminUserSearch" className={styles.searchLabel}>
                {t("searchUsersLabel")}
              </label>
              <div className={styles.searchActions}>
                <input
                  id="adminUserSearch"
                  type="search"
                  value={searchInput}
                  placeholder={t("searchUsersPlaceholder")}
                  onChange={(event) => setSearchInput(event.target.value)}
                />
                <button type="submit" className={styles.primary}>{t("search")}</button>
                <button type="button" className={styles.secondary} onClick={clearUserSearch}>
                  {t("clear")}
                </button>
              </div>
            </form>

            {!loadingUsers ? <p className={pageStyles.muted}>{t("adminUsersFound", { count: userTotal })}</p> : null}

            {usersError ? <p className={pageStyles.error}>{usersError}</p> : null}
            {loadingUsers ? <PageSpinner label={t("loadingUsers")} /> : null}
            {!loadingUsers && users.length === 0 ? <p className={pageStyles.muted}>{t("noUsersFound")}</p> : null}

            {!loadingUsers && users.length > 0 ? (
              <div className={styles.list}>
                {users.map((entry) => {
                  const isSelf = entry.id === user?.id;
                  const isBusy = busyId === entry.id;
                  const isAdminBusy = busyAdminId === entry.id;

                  return (
                    <article key={entry.id} className={`${pageStyles.card} ${styles.userRow}`}>
                      <Link href={`/profile/${entry.id}`} className={styles.userInfo}>
                        <h2 className={styles.userName}>
                          {entry.firstName} {entry.lastName}
                        </h2>
                        <p className={pageStyles.muted}>
                          @{entry.username} · {entry.email}
                        </p>
                        <div className={styles.meta}>
                          {entry.isSuperAdmin ? <span className={styles.badge}>{t("superAdmin")}</span> : entry.isAdmin ? <span className={styles.badge}>{t("admin")}</span> : null}
                          {entry.isRecommended ? (
                            <span className={`${styles.badge} ${styles.recommended}`}>{t("recommendedAuthor")}</span>
                          ) : null}
                          <span className={styles.badge}>{entry.recipeCount} {t("recipeCount")}</span>
                        </div>
                        {isSelf ? (
                          <span className={styles.selfNote}>{t("cannotRecommendSelf")}</span>
                        ) : null}
                      </Link>

                      <div className={styles.actions}>
                        <button
                          type="button"
                          className={entry.isRecommended ? styles.secondary : styles.primary}
                          onClick={() => toggleRecommendation(entry)}
                          disabled={isSelf || isBusy}
                        >
                          {isBusy
                            ? t("saving")
                            : entry.isRecommended
                              ? t("removeRecommendation")
                              : t("recommendAuthor")}
                        </button>
                        <button
                          type="button"
                          className={entry.isAdmin ? styles.secondary : styles.primary}
                          onClick={() => setAdminConfirm({ user: entry, nextValue: !entry.isAdmin })}
                          disabled={isSelf || isAdminBusy || Boolean(entry.isSuperAdmin)}
                          title={entry.isSuperAdmin ? t("superAdminProtected") : undefined}
                        >
                          {isAdminBusy
                            ? t("saving")
                            : entry.isAdmin
                              ? t("removeAdmin")
                              : t("assignAdmin")}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : null}

            {!loadingUsers && userTotalPages > 1 ? (
              <div className={styles.pagination}>
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={userPage <= 1}
                  onClick={() => setUserPage((v) => Math.max(1, v - 1))}
                >
                  {t("previous")}
                </button>
                <span className={styles.pageInfo}>{t("adminUsersPagination", { page: userPage, totalPages: userTotalPages })}</span>
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={userPage >= userTotalPages}
                  onClick={() => setUserPage((v) => Math.min(userTotalPages, v + 1))}
                >
                  {t("next")}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* ── Recipe Types tab ──────────────────────────────────── */}
        {activeTab === "types" ? (
          <div className={styles.tabPanel}>
            <p className={pageStyles.muted}>{t("recipeTypesAdminDescription")}</p>

            <form className={styles.typeForm} onSubmit={handleTypeCreate}>
              <label>
                <span>{t("recipeTypeNameLabel")}</span>
                <input
                  value={newTypeName}
                  onChange={(event) => setNewTypeName(event.target.value)}
                  placeholder={t("recipeTypeNamePlaceholder")}
                  required
                />
              </label>
              <label>
                <span>{t("recipeTypeDescriptionLabel")}</span>
                <textarea
                  value={newTypeDescription}
                  onChange={(event) => setNewTypeDescription(event.target.value)}
                  placeholder={t("recipeTypeDescriptionPlaceholder")}
                  rows={2}
                />
              </label>
              <label>
                <span>{t("recipeTypeColorLabel")}</span>
                <input
                  type="color"
                  value={newTypeColor}
                  onChange={(event) => setNewTypeColor(event.target.value)}
                  required
                />
              </label>
              <button type="submit" className={styles.primary} disabled={creatingType}>
                {creatingType ? t("saving") : t("addRecipeTypeButton")}
              </button>
            </form>

            {typesError ? <p className={pageStyles.error}>{typesError}</p> : null}
            {loadingTypes ? <PageSpinner label={t("loadingRecipeTypes")} /> : null}

            {!loadingTypes ? (
              <div className={styles.typesList}>
                {recipeTypes.map((type) => {
                  const isEditing = editingTypeId === type.id;
                  const isSaving = savingTypeId === type.id;
                  const isDeleting = deletingTypeId === type.id;

                  return (
                    <article key={type.id} className={styles.typeRow}>
                      {isEditing ? (
                        <div className={styles.typeEditRow}>
                          <input
                            type="color"
                            value={editColor}
                            onChange={(e) => setEditColor(e.target.value)}
                            className={styles.typeColorPicker}
                          />
                          <input
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className={styles.typeEditInput}
                          />
                          <textarea
                            value={editDescription}
                            onChange={(e) => setEditDescription(e.target.value)}
                            className={styles.typeEditTextarea}
                            placeholder={t("recipeTypeDescriptionPlaceholder")}
                            rows={2}
                          />
                          <button
                            type="button"
                            className={styles.primary}
                            onClick={() => saveEditType(type.id)}
                            disabled={isSaving}
                          >
                            {isSaving ? t("saving") : t("saveRecipeType")}
                          </button>
                          <button
                            type="button"
                            className={styles.secondary}
                            onClick={cancelEditType}
                            disabled={isSaving}
                          >
                            {t("cancelEdit")}
                          </button>
                        </div>
                      ) : (
                        <>
                          <span className={styles.typeSwatch} style={{ backgroundColor: type.color }} aria-hidden="true" />
                          <div className={styles.typeInfo}>
                            <p className={styles.typeName}>{type.name}</p>
                            {type.description ? <p className={styles.typeDescription}>{type.description}</p> : null}
                            <p className={pageStyles.muted}>{type.color}</p>
                          </div>
                          <div className={styles.typeActions}>
                            <button
                              type="button"
                              className={styles.secondary}
                              onClick={() => startEditType(type)}
                              disabled={isDeleting}
                            >
                              {t("editRecipeType")}
                            </button>
                            <button
                              type="button"
                              className={styles.danger}
                              onClick={() => setTypeDeleteConfirm({ type })}
                              disabled={isDeleting}
                            >
                              {isDeleting ? t("deleting") : t("deleteRecipeTypeButton")}
                            </button>
                          </div>
                        </>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* ── Ingredient types tab ──────────────────────────────── */}
        {activeTab === "ingredientTypes" ? <IngredientTypesTab /> : null}

        {activeTab === "comments" && user?.isSuperAdmin ? (
          <div className={styles.tabPanel}>
            <p className={pageStyles.muted}>{t("adminCommentsDescription")}</p>
            {commentsLoading ? <PageSpinner label={t("adminCommentsLoading")} /> : null}
            {commentsError && !commentsLoading ? <p className={pageStyles.error}>{commentsError}</p> : null}
            {!commentsLoading && !commentsError && comments.length === 0 ? <p className={pageStyles.muted}>{t("adminCommentsEmpty")}</p> : null}
            {!commentsLoading && !commentsError ? <div className={styles.list}>
              {comments.map((comment) => (
                <article key={`${comment.recipe.id}:${comment.id}`} className={styles.commentCard}>
                  <div className={styles.commentMeta}>
                    <span><Link href={`/profile/${comment.author.id}`}>@{comment.author.username}</Link> · <Link href={`/recipes/${comment.recipe.id}`}>{comment.recipe.title}</Link></span>
                    <time dateTime={comment.createdAt}>{formatDate(comment.createdAt)}</time>
                  </div>
                  <p>{comment.text}</p>
                  <div className={styles.typeActions}>
                    <button type="button" className={styles.danger} aria-label={t("deleteComment")} onClick={() => setCommentToDelete(comment)}>
                      {t("delete")}
                    </button>
                  </div>
                </article>
              ))}
            </div> : null}
            {!commentsLoading && !commentsError && commentsTotalPages > 1 ? <div className={styles.pagination}>
              <button type="button" className={styles.secondary} disabled={commentsPage <= 1} onClick={() => goToCommentsPage(commentsPage - 1)}>{t("previous")}</button>
              <span className={styles.pageInfo}>{t("adminUsersPagination", { page: commentsPage, totalPages: commentsTotalPages })}</span>
              <button type="button" className={styles.secondary} disabled={commentsPage >= commentsTotalPages} onClick={() => goToCommentsPage(commentsPage + 1)}>{t("next")}</button>
            </div> : null}
          </div>
        ) : null}

        {/* ── Audit Log tab ─────────────────────────────────────── */}
        {activeTab === "audit" ? (
          <div className={styles.tabPanel}>
            {loadingAudit ? <PageSpinner label={t("loadingAuditLogs")} /> : null}
            {auditError && !loadingAudit ? <p className={pageStyles.error}>{auditError}</p> : null}

            {!loadingAudit && auditLogs.length === 0 ? (
              <p className={pageStyles.muted}>{t("noAuditLogs")}</p>
            ) : null}

            {!loadingAudit && auditLogs.length > 0 ? (
              <div className={styles.auditTable}>
                <div className={styles.auditHeader}>
                  <span>{t("auditTime")}</span>
                  <span>{t("auditAdmin")}</span>
                  <span>{t("auditAction")}</span>
                  <span>{t("auditTarget")}</span>
                </div>
                {auditLogs.map((entry) => (
                  <div key={entry.id} className={styles.auditRow}>
                    <span className={styles.auditTime}>{formatDate(entry.createdAt)}</span>
                    <span className={styles.auditAdminName}>@{entry.adminUsername}</span>
                    <span className={styles.auditActionCell}>{formatAuditAction(entry.action)}</span>
                    <span className={pageStyles.muted}>{entry.targetName ?? "—"}</span>
                  </div>
                ))}
              </div>
            ) : null}

            {!loadingAudit && auditTotalPages > 1 ? (
              <div className={styles.pagination}>
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={auditPage <= 1}
                  onClick={() => setAuditPage((v) => Math.max(1, v - 1))}
                >
                  {t("previous")}
                </button>
                <span className={styles.pageInfo}>{t("adminUsersPagination", { page: auditPage, totalPages: auditTotalPages })}</span>
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={auditPage >= auditTotalPages}
                  onClick={() => setAuditPage((v) => Math.min(auditTotalPages, v + 1))}
                >
                  {t("next")}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>
    </main>
  );
}
