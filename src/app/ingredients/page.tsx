"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Dropdown } from "../../components/Dropdown";
import { Icon } from "../../components/Icon";
import { PageSpinner } from "../../components/PageSpinner";
import { createIngredient, deleteIngredient, getIngredients, updateIngredient } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { IngredientDetails, IngredientInput, IngredientType, PaginatedIngredients } from "../../lib/types";
import { useTranslation } from "../../lib/useTranslation";
import pageStyles from "../page.module.scss";
import { IngredientForm } from "./IngredientForm";
import styles from "./page.module.scss";

const PAGE_SIZE = 30;
const SEARCH_DELAY = 300;
const UNTYPED_FILTER = "none";
const COLLAPSED_NAMES = 10;

const fullName = ({ name, variant }: IngredientInput) => [name, variant].filter(Boolean).join(" ");

export default function IngredientsPage() {
  const { isLoggedIn, authLoading } = useAuth();
  const { t } = useTranslation();

  if (authLoading || isLoggedIn) return <IngredientCatalog />;

  return (
    <main className={pageStyles.page}>
      <section className={pageStyles.card}>
        <h1>{t("ingredients")}</h1>
        <p>{t("ingredientsLoginRequired")}</p>
        <div className={pageStyles.actions}>
          <Link href="/login">{t("login")}</Link>
        </div>
      </section>
    </main>
  );
}

function IngredientCatalog() {
  const { token, user, showApiError, showSuccess } = useAuth();
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState({ query: "", type: "", page: 1 });
  const [settledFilters, setSettledFilters] = useState<typeof filters | null>(null);
  const [result, setResult] = useState<PaginatedIngredients | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addFormKey, setAddFormKey] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<IngredientDetails | null>(null);
  const [deleting, setDeleting] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);

  const isAdmin = Boolean(user?.isAdmin);
  const loading = settledFilters !== filters;
  const types = result?.types ?? [];

  useEffect(() => {
    const query = search.trim();
    if (query === filters.query) return;
    const timeout = window.setTimeout(() => setFilters((current) => ({ ...current, query, page: 1 })), SEARCH_DELAY);
    return () => window.clearTimeout(timeout);
  }, [filters.query, search]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    getIngredients(token, { ...filters, limit: PAGE_SIZE })
      .then((response) => {
        if (!active) return;
        setResult(response);
        setFailed(false);
      })
      .catch((error) => {
        if (!active) return;
        setFailed(true);
        showApiError(error, t("cannotLoadCatalogIngredients"));
      })
      .finally(() => { if (active) setSettledFilters(filters); });
    return () => { active = false; };
  }, [filters, showApiError, t, token]);

  // A new object makes the list load again with the same filters.
  function reload() {
    setFilters((current) => ({ ...current }));
  }

  function changePage(page: number) {
    setFilters((current) => ({ ...current, page }));
    toolbarRef.current?.scrollIntoView?.();
  }

  async function handleCreate(input: IngredientInput) {
    if (!token) return;
    try {
      const created = await createIngredient(input, token);
      showSuccess(t("ingredientCreated", { name: fullName(created) }));
      setAddFormKey((key) => key + 1);
      reload();
    } catch (error) {
      showApiError(error, t("cannotSaveIngredient"));
    }
  }

  async function handleUpdate(id: string, input: IngredientInput) {
    if (!token) return false;
    try {
      const updated = await updateIngredient(id, input, token);
      setResult((current) => current && {
        ...current, items: current.items.map((item) => (item.id === id ? updated : item)),
      });
      showSuccess(t("ingredientUpdated", { name: fullName(updated) }));
      return true;
    } catch (error) {
      showApiError(error, t("cannotSaveIngredient"));
      return false;
    }
  }

  async function handleDelete() {
    if (!token || !deleteTarget) return;
    setDeleting(true);
    try {
      await deleteIngredient(deleteTarget.id, token);
      showSuccess(t("ingredientDeleted", { name: fullName(deleteTarget) }));
      reload();
    } catch (error) {
      showApiError(error, t("cannotDeleteIngredient"));
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  }

  function summary({ total }: PaginatedIngredients) {
    if (total > 0) return t("catalogIngredientsFound", { count: total });
    return filters.query || filters.type ? t("noCatalogIngredients") : t("noIngredientsYet");
  }

  return (
    <main className={pageStyles.page}>
      {deleteTarget ? (
        <ConfirmDialog
          title={t("deleteIngredientTitle")}
          description={t("deleteIngredientConfirm", { name: fullName(deleteTarget) })}
          loading={deleting}
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      ) : null}

      <header className={pageStyles.pageHeader}>
        <div>
          <h1>{t("ingredients")}</h1>
          <p>{t("ingredientsPageDescription")}</p>
        </div>
        {isAdmin && !adding ? (
          <button type="button" className={pageStyles.button} onClick={() => setAdding(true)}>
            <Icon name="plus" size={18} strokeWidth={2.2} />
            {t("addRecipeAddIngredient")}
          </button>
        ) : null}
      </header>

      {isAdmin && adding ? (
        <section className={`${pageStyles.card} ${styles.addCard}`}>
          <IngredientForm
            key={addFormKey}
            title={t("addRecipeAddIngredient")}
            types={types}
            onSave={handleCreate}
            onCancel={() => setAdding(false)}
          />
        </section>
      ) : null}

      <div ref={toolbarRef} className={styles.toolbar}>
        <label className={pageStyles.filterField}>
          <span>{t("searchCatalogIngredientsLabel")}</span>
          <input
            type="search"
            value={search}
            placeholder={t("searchCatalogIngredientsPlaceholder")}
            maxLength={100}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <div className={pageStyles.filterField}>
          <span>{t("ingredientReviewType")}</span>
          <Dropdown
            label={t("ingredientReviewType")}
            placeholder={t("pantryAllTypes")}
            value={filters.type}
            options={[
              { value: "", label: t("pantryAllTypes") },
              { value: UNTYPED_FILTER, label: t("ingredientReviewNoType") },
              ...types.map((type) => ({ value: type.id, label: type.name })),
            ]}
            onChange={(type) => setFilters((current) => ({ ...current, type, page: 1 }))}
          />
        </div>
      </div>

      {loading && (failed || !result) ? <PageSpinner label={t("loadingCatalogIngredients")} /> : null}
      {failed && !loading ? <p className={pageStyles.error}>{t("cannotLoadCatalogIngredients")}</p> : null}

      {result && !failed ? (
        <div className={styles.results}>
          {loading ? <PageSpinner overlay label={t("loadingCatalogIngredients")} /> : null}
          <p className={pageStyles.muted}>{summary(result)}</p>
          <ul className={styles.list} aria-busy={loading}>
            {result.items.map((ingredient) => (
              <IngredientItem
                key={ingredient.id}
                ingredient={ingredient}
                types={types}
                canEdit={isAdmin}
                onSave={(input) => handleUpdate(ingredient.id, input)}
                onDelete={() => setDeleteTarget(ingredient)}
              />
            ))}
          </ul>
          {result.totalPages > 1 ? (
            <div className={styles.pagination}>
              <button
                type="button"
                className={styles.secondary}
                disabled={result.page <= 1}
                onClick={() => changePage(result.page - 1)}
              >
                {t("previous")}
              </button>
              <span className={styles.pageInfo}>
                {t("adminUsersPagination", { page: result.page, totalPages: result.totalPages })}
              </span>
              <button
                type="button"
                className={styles.secondary}
                disabled={result.page >= result.totalPages}
                onClick={() => changePage(result.page + 1)}
              >
                {t("next")}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </main>
  );
}

function IngredientItem({ ingredient, types, canEdit, onSave, onDelete }: {
  ingredient: IngredientDetails;
  types: IngredientType[];
  canEdit: boolean;
  onSave: (input: IngredientInput) => Promise<boolean>;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const itemRef = useRef<HTMLLIElement>(null);
  const [editing, setEditing] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const [showAllNames, setShowAllNames] = useState(false);
  const type = types.find((item) => item.id === ingredient.typeId);
  const label = fullName(ingredient);
  const otherNames = showAllNames ? ingredient.otherNames : ingredient.otherNames.slice(0, COLLAPSED_NAMES);
  const extraNames = ingredient.otherNames.length - COLLAPSED_NAMES;

  // The form is much taller than the card, so switching between them can move the item off the screen.
  useEffect(() => {
    if (editing || returnFocus) itemRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [editing, returnFocus]);

  function closeForm() {
    setEditing(false);
    setReturnFocus(true);
  }

  if (editing && canEdit) {
    return (
      <li ref={itemRef} className={`${styles.item} ${styles.itemEditing}`}>
        <IngredientForm
          title={t("editIngredientTitle", { name: label })}
          ingredient={ingredient}
          types={types}
          onSave={async (input) => { if (await onSave(input)) closeForm(); }}
          onCancel={closeForm}
        />
      </li>
    );
  }

  return (
    <li ref={itemRef} className={styles.item}>
      <div className={styles.itemHeader}>
        <h2>
          {ingredient.name}
          {ingredient.variant ? <span> {ingredient.variant}</span> : null}
        </h2>
        {type ? <span className={styles.type}>{type.name}</span> : null}
      </div>
      {otherNames.length > 0 ? (
        <p className={styles.otherNames}>
          <span>{t("ingredientOtherNames")}:</span> {otherNames.join(", ")}
          {extraNames > 0 ? (
            <>
              {showAllNames ? " " : "… "}
              <button type="button" aria-expanded={showAllNames} onClick={() => setShowAllNames(!showAllNames)}>
                {showAllNames ? t("showFewerIngredientNames") : t("showMoreIngredientNames", { count: extraNames })}
              </button>
            </>
          ) : null}
        </p>
      ) : null}
      {canEdit ? (
        <div className={styles.itemActions}>
          <button
            type="button"
            autoFocus={returnFocus}
            className={styles.secondary}
            aria-label={`${t("edit")} ${label}`}
            onClick={() => setEditing(true)}
          >
            {t("edit")}
          </button>
          <button type="button" className={styles.danger} aria-label={`${t("delete")} ${label}`} onClick={onDelete}>
            {t("delete")}
          </button>
        </div>
      ) : null}
    </li>
  );
}
