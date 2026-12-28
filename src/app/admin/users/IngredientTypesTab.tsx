"use client";

import { FormEvent, useEffect, useState } from "react";
import { ConfirmDialog } from "../../../components/ConfirmDialog";
import { Dropdown } from "../../../components/Dropdown";
import { PageSpinner } from "../../../components/PageSpinner";
import {
  assignIngredientType,
  createIngredientType,
  deleteIngredientType,
  getCatalogIngredients,
  getIngredientTypes,
  updateIngredientType,
} from "../../../lib/api";
import { useAuth } from "../../../lib/auth";
import { CatalogIngredient, IngredientType, IngredientTypeSummary } from "../../../lib/types";
import { useTranslation } from "../../../lib/useTranslation";
import pageStyles from "../../page.module.scss";
import styles from "./page.module.scss";

const PAGE_SIZE = 20;
const NAME_MAX_LENGTH = 80;
const UNTYPED_FILTER = "none";

const byName = (a: IngredientType, b: IngredientType) => a.name.localeCompare(b.name, "sr-Latn");

export function IngredientTypesTab() {
  const { token, showApiError, showSuccess } = useAuth();
  const { t } = useTranslation();
  const [types, setTypes] = useState<IngredientTypeSummary[]>([]);
  const [untypedCount, setUntypedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<IngredientType | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<IngredientTypeSummary | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [catalogVersion, setCatalogVersion] = useState(0);

  useEffect(() => {
    if (!token) return;
    let active = true;
    getIngredientTypes(token)
      .then((response) => {
        if (!active) return;
        setTypes(response.items);
        setUntypedCount(response.untypedCount);
        setLoadError("");
      })
      .catch((error) => {
        if (!active) return;
        setLoadError(t("cannotLoadIngredientTypes"));
        showApiError(error, t("cannotLoadIngredientTypes"));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [showApiError, t, token]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !newName.trim()) return;

    setCreating(true);
    try {
      const created = await createIngredientType(newName.trim(), token);
      setTypes((current) => [...current, { ...created, ingredientCount: 0 }].sort(byName));
      setNewName("");
      showSuccess(t("ingredientTypeCreated"));
    } catch (error) {
      showApiError(error, t("cannotCreateIngredientType"));
    } finally {
      setCreating(false);
    }
  }

  async function handleRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !editing || !editing.name.trim()) return;

    setBusyId(editing.id);
    try {
      const updated = await updateIngredientType(editing.id, editing.name.trim(), token);
      setTypes((current) => current.map((type) => (type.id === updated.id ? { ...type, ...updated } : type)).sort(byName));
      setEditing(null);
      showSuccess(t("ingredientTypeUpdated"));
    } catch (error) {
      showApiError(error, t("cannotUpdateIngredientType"));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete() {
    if (!token || !deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);

    setBusyId(target.id);
    try {
      await deleteIngredientType(target.id, token);
      setTypes((current) => current.filter((type) => type.id !== target.id));
      setUntypedCount((count) => count + target.ingredientCount);
      setCatalogVersion((version) => version + 1);
      showSuccess(t("ingredientTypeDeleted"));
    } catch (error) {
      showApiError(error, t("cannotDeleteIngredientType"));
    } finally {
      setBusyId(null);
    }
  }

  function moveCount(from: string | null, to: string | null) {
    setTypes((current) => current.map((type) => {
      if (type.id === from) return { ...type, ingredientCount: type.ingredientCount - 1 };
      if (type.id === to) return { ...type, ingredientCount: type.ingredientCount + 1 };
      return type;
    }));
    if (from === null) setUntypedCount((count) => count - 1);
    if (to === null) setUntypedCount((count) => count + 1);
  }

  return (
    <div className={styles.tabPanel}>
      {deleteTarget ? (
        <ConfirmDialog
          title={t("deleteIngredientTypeTitle")}
          description={t("deleteIngredientTypeConfirm", { name: deleteTarget.name, count: deleteTarget.ingredientCount })}
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      ) : null}

      <p className={pageStyles.muted}>{t("ingredientTypesAdminDescription")}</p>

      <form className={`${styles.typeForm} ${styles.typeFormCompact}`} onSubmit={handleCreate}>
        <label>
          <span>{t("recipeTypeNameLabel")}</span>
          <input
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder={t("ingredientTypeNamePlaceholder")}
            maxLength={NAME_MAX_LENGTH}
            required
          />
        </label>
        <button type="submit" className={styles.primary} disabled={creating}>
          {creating ? t("saving") : t("addIngredientTypeButton")}
        </button>
      </form>

      {loading ? <PageSpinner label={t("loadingIngredientTypes")} /> : null}
      {loadError ? <p className={pageStyles.error}>{loadError}</p> : null}
      {!loading && !loadError && types.length === 0 ? <p className={pageStyles.muted}>{t("noIngredientTypes")}</p> : null}

      {types.length > 0 ? (
        <div className={styles.typesList}>
          {types.map((type) => {
            const isBusy = busyId === type.id;

            return (
              <article key={type.id} className={styles.typeRow}>
                {editing?.id === type.id ? (
                  <form className={styles.typeEditRow} onSubmit={handleRename}>
                    <input
                      autoFocus
                      aria-label={t("recipeTypeNameLabel")}
                      className={styles.typeEditInput}
                      value={editing.name}
                      onChange={(event) => setEditing({ id: type.id, name: event.target.value })}
                      maxLength={NAME_MAX_LENGTH}
                      required
                    />
                    <div className={styles.typeActions}>
                      <button type="submit" className={styles.primary} disabled={isBusy}>
                        {isBusy ? t("saving") : t("save")}
                      </button>
                      <button type="button" className={styles.secondary} onClick={() => setEditing(null)} disabled={isBusy}>
                        {t("cancel")}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className={styles.typeLabel}>
                      <p className={styles.typeName}>{type.name}</p>
                      <p className={styles.typeDescription}>{t("ingredientTypeUsage", { count: type.ingredientCount })}</p>
                    </div>
                    <div className={styles.typeActions}>
                      <button
                        type="button"
                        className={styles.secondary}
                        onClick={() => setEditing({ id: type.id, name: type.name })}
                        disabled={isBusy}
                      >
                        {t("edit")}
                      </button>
                      <button type="button" className={styles.danger} onClick={() => setDeleteTarget(type)} disabled={isBusy}>
                        {isBusy ? t("deleting") : t("delete")}
                      </button>
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </div>
      ) : null}

      {!loading && !loadError ? (
        <IngredientAssignments
          types={types}
          untypedCount={untypedCount}
          catalogVersion={catalogVersion}
          onAssigned={moveCount}
        />
      ) : null}
    </div>
  );
}

function IngredientAssignments({ types, untypedCount, catalogVersion, onAssigned }: {
  types: IngredientTypeSummary[];
  untypedCount: number;
  catalogVersion: number;
  onAssigned: (from: string | null, to: string | null) => void;
}) {
  const { token, showApiError, showSuccess } = useAuth();
  const { t } = useTranslation();
  const [ingredients, setIngredients] = useState<CatalogIngredient[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loadError, setLoadError] = useState("");
  const [settledRequest, setSettledRequest] = useState("");

  const typeFilter = filter === UNTYPED_FILTER || types.some((type) => type.id === filter) ? filter : "";
  const currentRequest = JSON.stringify([query, typeFilter, page, catalogVersion]);
  const loading = settledRequest !== currentRequest;

  useEffect(() => {
    if (!token) return;
    let active = true;
    getCatalogIngredients(token, { query, type: typeFilter, page, limit: PAGE_SIZE })
      .then((response) => {
        if (!active) return;
        setIngredients(response.items);
        setTotal(response.total);
        setTotalPages(response.totalPages);
        setPage(response.page);
        setLoadError("");
      })
      .catch((error) => {
        if (!active) return;
        setLoadError(t("cannotLoadCatalogIngredients"));
        showApiError(error, t("cannotLoadCatalogIngredients"));
      })
      .finally(() => { if (active) setSettledRequest(currentRequest); });
    return () => { active = false; };
  }, [currentRequest, page, query, showApiError, t, token, typeFilter]);

  const totalIngredients = types.reduce((sum, type) => sum + type.ingredientCount, untypedCount);
  const typeOptions = [
    { value: "", label: t("ingredientReviewNoType") },
    ...types.map((type) => ({ value: type.id, label: type.name })),
  ];
  const filterOptions = [
    { value: "", label: `${t("allCatalogIngredients")} (${totalIngredients})` },
    { value: UNTYPED_FILTER, label: `${t("ingredientReviewNoType")} (${untypedCount})` },
    ...types.map((type) => ({ value: type.id, label: `${type.name} (${type.ingredientCount})` })),
  ];

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setQuery(searchInput.trim());
  }

  function clearSearch() {
    setSearchInput("");
    setQuery("");
    setFilter("");
    setPage(1);
  }

  function changeFilter(value: string) {
    setFilter(value);
    setPage(1);
  }

  async function assign(ingredient: CatalogIngredient, typeId: string | null) {
    const previous = ingredient.typeId;
    if (!token || typeId === previous) return;
    const replaceType = (from: string | null, to: string | null) => setIngredients((current) =>
      current.map((item) => (item.id === ingredient.id && item.typeId === from ? { ...item, typeId: to } : item)));

    replaceType(previous, typeId);
    try {
      await assignIngredientType(ingredient.id, typeId, token);
      onAssigned(previous, typeId);
      showSuccess(t("ingredientTypeAssigned"));
    } catch (error) {
      replaceType(typeId, previous);
      showApiError(error, t("cannotAssignIngredientType"));
    }
  }

  return (
    <section className={styles.assignments}>
      <div>
        <h2>{t("assignIngredientTypesTitle")}</h2>
        <p className={pageStyles.muted}>{t("assignIngredientTypesDescription")}</p>
      </div>

      <form className={styles.searchBar} onSubmit={submitSearch}>
        <label htmlFor="catalogIngredientSearch" className={styles.searchLabel}>
          {t("searchCatalogIngredientsLabel")}
        </label>
        <div className={styles.searchActions}>
          <input
            id="catalogIngredientSearch"
            type="search"
            value={searchInput}
            placeholder={t("searchCatalogIngredientsPlaceholder")}
            maxLength={100}
            onChange={(event) => setSearchInput(event.target.value)}
          />
          <button type="submit" className={styles.primary}>{t("search")}</button>
          <button type="button" className={styles.secondary} onClick={clearSearch}>{t("clear")}</button>
        </div>
      </form>

      <div className={styles.assignFilter}>
        <span className={styles.searchLabel}>{t("ingredientTypeFilterLabel")}</span>
        <Dropdown
          label={t("ingredientTypeFilterLabel")}
          placeholder={t("allCatalogIngredients")}
          value={typeFilter}
          options={filterOptions}
          onChange={changeFilter}
        />
      </div>

      {loading ? <PageSpinner label={t("loadingCatalogIngredients")} /> : null}
      {loadError && !loading ? <p className={pageStyles.error}>{loadError}</p> : null}
      {!loading && !loadError ? (
        <p className={pageStyles.muted}>
          {total > 0 ? t("catalogIngredientsFound", { count: total }) : t("noCatalogIngredients")}
        </p>
      ) : null}

      {!loading && !loadError && ingredients.length > 0 ? (
        <div className={styles.assignList}>
          {ingredients.map((ingredient) => (
            <div key={ingredient.id} className={styles.assignRow}>
              <span className={styles.typeName}>{ingredient.name}</span>
              <Dropdown
                label={t("ingredientTypeSelectLabel", { name: ingredient.name })}
                placeholder={t("ingredientReviewNoType")}
                value={ingredient.typeId ?? ""}
                options={typeOptions}
                onChange={(value) => assign(ingredient, value || null)}
              />
            </div>
          ))}
        </div>
      ) : null}

      {!loading && !loadError && totalPages > 1 ? (
        <div className={styles.pagination}>
          <button type="button" className={styles.secondary} disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {t("previous")}
          </button>
          <span className={styles.pageInfo}>{t("adminUsersPagination", { page, totalPages })}</span>
          <button type="button" className={styles.secondary} disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
            {t("next")}
          </button>
        </div>
      ) : null}
    </section>
  );
}
