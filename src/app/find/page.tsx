"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { PageSpinner } from "@/components/PageSpinner";
import { RecipeTypeBadges } from "@/components/RecipeTypeBadges";
import { StarRating } from "@/components/StarRating";
import {
  addRecipeToCollection,
  getRecipeCollections,
  getRecipeTypes,
  getSavedRecipes,
  searchRecipes,
  toggleSaveRecipe,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTranslation } from "@/lib/useTranslation";
import { RecipeCollection, RecipeListItem, RecipeType } from "@/lib/types";
import styles from "../page.module.scss";
import warm from "../recipes/warm-recipes.module.scss";

export default function FindPage() {
  const { token, isLoggedIn, showApiError, showSuccess } = useAuth();
  const { t } = useTranslation();
  const [recipes, setRecipes] = useState<RecipeListItem[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [collections, setCollections] = useState<RecipeCollection[]>([]);
  const [busyCollectionRecipeId, setBusyCollectionRecipeId] = useState<string | null>(null);
  const [selectedCollectionByRecipe, setSelectedCollectionByRecipe] = useState<Record<string, string>>({});
  const [openCollectionPickerRecipeId, setOpenCollectionPickerRecipeId] = useState<string | null>(null);
  const [recipeTypes, setRecipeTypes] = useState<RecipeType[]>([]);
  const [selectedTypeIds, setSelectedTypeIds] = useState<string[]>([]);
  const [groceriesInput, setGroceriesInput] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const searchRequestIdRef = useRef(0);

  useEffect(() => {
    getRecipeTypes()
      .then(setRecipeTypes)
      .catch(() => {
        setRecipeTypes([]);
      });
  }, []);

  useEffect(() => {
    if (!token || !isLoggedIn) {
      setCollections([]);
      setSelectedCollectionByRecipe({});
      setOpenCollectionPickerRecipeId(null);
      return;
    }

    getRecipeCollections(token)
      .then(setCollections)
      .catch(() => {
        setCollections([]);
      });
  }, [isLoggedIn, token]);

  async function runSearch(query: string, typeIds: string[] = selectedTypeIds) {
    if (!token) {
      showApiError(new Error(t("mustBeLogged")), t("mustBeLogged"));
      return;
    }

    const requestId = searchRequestIdRef.current + 1;
    searchRequestIdRef.current = requestId;
    setIsSearching(true);

    try {
      const foundRecipes = await searchRecipes(query, token, typeIds);
      const savedRecipes = await getSavedRecipes(token);

      if (requestId !== searchRequestIdRef.current) {
        return;
      }

      setRecipes(foundRecipes);
      setSavedIds(savedRecipes.map((recipe) => recipe.id));
    } catch (searchError) {
      if (requestId === searchRequestIdRef.current) {
        showApiError(searchError, t("searchFailed"));
      }
    } finally {
      if (requestId === searchRequestIdRef.current) {
        setIsSearching(false);
      }
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSearch(groceriesInput);
  }

  async function handleSave(recipeId: string) {
    if (!token) {
      return;
    }

    setSavingId(recipeId);

    try {
      const result = await toggleSaveRecipe(recipeId, token);
      setSavedIds((prev) => {
        const hasRecipe = prev.includes(recipeId);

        if (result.saved && !hasRecipe) {
          return [...prev, recipeId];
        }

        if (!result.saved && hasRecipe) {
          return prev.filter((id) => id !== recipeId);
        }

        return prev;
      });
      showSuccess(t(result.saved ? "recipeSavedToCollection" : "recipeRemovedFromCollection"));
    } catch (err) {
      showApiError(err, t("saveFailed"));
    } finally {
      setSavingId(null);
    }
  }

  async function handleAddToCollection(recipeId: string) {
    if (!token) {
      return;
    }

    const collectionId = selectedCollectionByRecipe[recipeId];
    if (!collectionId) {
      return;
    }

    setBusyCollectionRecipeId(recipeId);

    try {
      const updated = await addRecipeToCollection(collectionId, recipeId, token);
      setCollections((prev) => prev.map((collection) => (collection.id === collectionId ? updated : collection)));
      setSavedIds((prev) => (prev.includes(recipeId) ? prev : [...prev, recipeId]));
      showSuccess(t("recipeAddedToNamedCollection", { name: updated.name }));
    } catch (err) {
      showApiError(err, t("collectionAddRecipeFailed"));
    } finally {
      setBusyCollectionRecipeId(null);
    }
  }

  function getSelectedCollectionName(recipeId: string) {
    const selectedId = selectedCollectionByRecipe[recipeId];
    if (!selectedId) return t("chooseCollection");
    const selected = collections.find((collection) => collection.id === selectedId);
    return selected?.name ?? t("chooseCollection");
  }

  function toggleTypeId(typeId: string) {
    const nextIds = selectedTypeIds.includes(typeId)
      ? selectedTypeIds.filter((id) => id !== typeId)
      : [...selectedTypeIds, typeId];

    setSelectedTypeIds(nextIds);
    void runSearch(groceriesInput, nextIds);
  }

  function selectAllTypes() {
    const nextIds = recipeTypes.map((type) => type.id);
    setSelectedTypeIds(nextIds);
    void runSearch(groceriesInput, nextIds);
  }

  if (!isLoggedIn) {
    return (
      <main className={`${styles.page} ${warm.page}`}>
        <section className={styles.card}>
          <h1>{t("searchAvailableAfterLogin")}</h1>
          <p className={styles.muted}>{t("loginAndSearch")}</p>
          <div className={styles.actions}>
            <Link href="/login">{t("login")}</Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <header className={styles.pageHeader}>
        <div>
          <h1>{t("findTitle")}</h1>
          <p>{t("findDescription")}</p>
        </div>
      </header>

      <form className={`${styles.form} ${styles.searchPanel} ${warm.searchPanel}`} onSubmit={handleSubmit}>
        <div className={styles.field}>
          <label htmlFor="groceries">{t("ingredientsFieldLabel")}</label>
          {groceriesInput.trim() ? (
            <div className={warm.ingredientChips}>
              {groceriesInput.split(/[,\s]+/).filter(Boolean).map((ingredient, index) => (
                <button
                  type="button"
                  key={`${ingredient}-${index}`}
                  aria-label={`${t("delete")} ${ingredient}`}
                  onClick={() => setGroceriesInput(
                    groceriesInput.split(/[,\s]+/).filter(Boolean).filter((_, itemIndex) => itemIndex !== index).join(", "),
                  )}
                >
                  {ingredient} <span aria-hidden="true">×</span>
                </button>
              ))}
            </div>
          ) : null}
          <input
            id="groceries"
            name="groceries"
            value={groceriesInput}
            placeholder={t("ingredientsFieldPlaceholder")}
            onChange={(event) => setGroceriesInput(event.target.value)}
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="findTypeIds">{t("recipeTypesLabel")}</label>
          <div id="findTypeIds" className={styles.typeQuickFilters}>
            <button
              type="button"
              className={`${styles.typeQuickFilterBtn} ${selectedTypeIds.length === 0 ? styles.typeQuickFilterBtnActive : ""}`}
              aria-pressed={selectedTypeIds.length === 0}
              onClick={() => {
                setSelectedTypeIds([]);
                void runSearch(groceriesInput, []);
              }}
            >
              {t("reset")}
            </button>
            <button
              type="button"
              className={`${styles.typeQuickFilterBtn} ${selectedTypeIds.length > 0 && selectedTypeIds.length === recipeTypes.length ? styles.typeQuickFilterBtnActive : ""}`}
              aria-pressed={selectedTypeIds.length > 0 && selectedTypeIds.length === recipeTypes.length}
              onClick={selectAllTypes}
              disabled={recipeTypes.length === 0}
            >
              {t("selectAllTypes")}
            </button>
            {recipeTypes.map((type) => {
              const active = selectedTypeIds.includes(type.id);
              return (
                <button
                  key={type.id}
                  type="button"
                  className={`${styles.typeQuickFilterBtn} ${active ? styles.typeQuickFilterBtnActive : ""}`}
                  aria-pressed={active}
                  onClick={() => toggleTypeId(type.id)}
                >
                  {type.name}
                </button>
              );
            })}
          </div>
        </div>
        <button className={styles.button} disabled={isSearching}>
          <Icon name="search" size={18} />
          {isSearching ? t("loading") : t("searchButton")}
        </button>
      </form>

      {isSearching ? <PageSpinner label={t("loadingRecipes")} /> : null}

      <section className={`${styles.grid} ${warm.grid}`}>
        {recipes.map((recipe) => {
          const imageUrl = recipe.media?.find((item) => item.type === "image" && item.url)?.url;
          return (
          <article className={`${styles.card} ${styles.recipeCard} ${warm.recipeCard}`} key={recipe.id}>
            <Link href={`/recipes/${recipe.id}`} className={warm.recipeLink}>
              <div className={warm.imageFrame} aria-hidden="true">
                <Icon name="chefHat" size={48} />
                {imageUrl ? (
                  <img
                    key={imageUrl}
                    src={imageUrl}
                    alt=""
                    className={warm.recipeImage}
                    onError={(event) => { event.currentTarget.hidden = true; }}
                  />
                ) : null}
              </div>
              <div className={warm.recipeBody}>
              <h2>{recipe.title}</h2>
              <p>{recipe.shortDescription}</p>
              <RecipeTypeBadges types={recipe.types} maxVisible={3} />
              <div className={styles.meta}>
                <span>{t("matches", { count: recipe.matchedGroceries ?? 0 })}</span>
                {recipe.preparationTime ? <span>{recipe.preparationTime}</span> : null}
              </div>
              <div className={styles.cardRating}>
                <StarRating averageRating={recipe.averageRating} ratingsCount={recipe.ratingsCount} />
              </div>
              </div>
            </Link>
            <div className={styles.cardFooter}>
              <Link href={`/profile/${recipe.author.id}`} className={styles.authorLink}>
                <span className={styles.avatar}>
                  {`${recipe.author.username}`.slice(0, 1).toUpperCase()}
                </span>
                <span>@{recipe.author.username}</span>
              </Link>
              <div className={styles.cardActions}>
                <button
                  type="button"
                  className={`${styles.saveBtn} ${savedIds.includes(recipe.id) ? styles.saveBtnActive : ""}`}
                  aria-pressed={savedIds.includes(recipe.id)}
                  disabled={savingId === recipe.id}
                  onClick={() => handleSave(recipe.id)}
                >
                  {savingId === recipe.id
                    ? "..."
                    : savedIds.includes(recipe.id)
                      ? t("saved")
                      : t("save")}
                </button>
              </div>
            </div>
            {collections.length > 0 ? (
              <div className={styles.collectionPickerRow}>
                <div className={styles.collectionPicker}>
                  <button
                    type="button"
                    className={styles.collectionPickerTrigger}
                    onClick={() =>
                      setOpenCollectionPickerRecipeId((current) => (current === recipe.id ? null : recipe.id))
                    }
                  >
                    <span>{getSelectedCollectionName(recipe.id)}</span>
                    <Icon name="chevronDown" size={16} />
                  </button>
                  {openCollectionPickerRecipeId === recipe.id ? (
                    <div className={styles.collectionPickerMenu}>
                      {collections.map((collection) => (
                        <button
                          key={collection.id}
                          type="button"
                          className={`${styles.collectionPickerItem} ${
                            selectedCollectionByRecipe[recipe.id] === collection.id
                              ? styles.collectionPickerItemActive
                              : ""
                          }`}
                          onClick={() => {
                            setSelectedCollectionByRecipe((current) => ({
                              ...current,
                              [recipe.id]: collection.id,
                            }));
                            setOpenCollectionPickerRecipeId(null);
                          }}
                        >
                          {collection.name}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
                <button
                  type="button"
                  className={styles.collectionAddButton}
                  onClick={() => {
                    setOpenCollectionPickerRecipeId(null);
                    void handleAddToCollection(recipe.id);
                  }}
                  disabled={!selectedCollectionByRecipe[recipe.id] || busyCollectionRecipeId === recipe.id}
                >
                  {busyCollectionRecipeId === recipe.id ? t("saving") : t("addToCollection")}
                </button>
              </div>
            ) : null}
          </article>
          );
        })}
      </section>
    </main>
  );
}
