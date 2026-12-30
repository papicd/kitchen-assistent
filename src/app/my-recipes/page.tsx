"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Avatar } from "../../components/Avatar";
import { CollectionPicker, usePickerCollections } from "../../components/CollectionPicker";
import { PageSpinner } from "../../components/PageSpinner";
import { RecipeTypeBadges } from "../../components/RecipeTypeBadges";
import { StarRating } from "../../components/StarRating";
import {
  getRatedRecipes,
  getSavedRecipes,
  rateRecipe,
  toggleSaveRecipe,
} from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useTranslation } from "../../lib/useTranslation";
import { RecipeListItem } from "../../lib/types";
import styles from "../page.module.scss";

type Tab = "saved" | "rated";

export default function MyRecipesPage() {
  const { token, isLoggedIn, authLoading, showApiError, showSuccess } = useAuth();
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>("saved");
  const [savedRecipes, setSavedRecipes] = useState<RecipeListItem[]>([]);
  const [ratedRecipes, setRatedRecipes] = useState<RecipeListItem[]>([]);
  const { collections, setCollections, loadCollections, collectionsLoading, currentSession } = usePickerCollections(token, isLoggedIn);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busySaveId, setBusySaveId] = useState<string | null>(null);
  const [busyRateId, setBusyRateId] = useState<string | null>(null);
  const [busyCollectionRecipeIds, setBusyCollectionRecipeIds] = useState<string[]>([]);

  useEffect(() => {
    setBusySaveId(null);
    setBusyCollectionRecipeIds([]);
  }, [token, isLoggedIn]);

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    if (!token || !isLoggedIn) {
      setLoading(false);
      setSavedRecipes([]);
      setRatedRecipes([]);
      return () => { active = false; };
    }

    setLoading(true);
    Promise.all([
      getSavedRecipes(token),
      getRatedRecipes(token),
    ])
      .then(([saved, rated]) => {
        if (!active) return;
        setSavedRecipes(saved);
        setRatedRecipes(rated);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : t("cannotLoadRecipe"));
        showApiError(err, t("cannotLoadRecipe"));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authLoading, isLoggedIn, showApiError, token, t]);

  const savedIds = useMemo(() => savedRecipes.map((recipe) => recipe.id), [savedRecipes]);
  async function handleToggleSave(recipeId: string) {
    if (!token) return;

    const valid = currentSession();
    setBusySaveId(recipeId);

    try {
      const result = await toggleSaveRecipe(recipeId, token);
      if (!valid()) return;

      if (!result.saved) {
        setSavedRecipes((prev) => prev.filter((recipe) => recipe.id !== recipeId));
        setCollections((prev) => prev.map((collection) => ({ ...collection, recipeIds: collection.recipeIds.filter((id) => id !== recipeId) })));
      } else {
        const refreshed = await getSavedRecipes(token);
        if (!valid()) return;
        setSavedRecipes(refreshed);
      }
      showSuccess(t(result.saved ? "recipeSavedToCollection" : "recipeRemovedFromCollection"));
    } catch (err) {
      if (valid()) showApiError(err, t("saveFailed"));
    } finally {
      if (valid()) setBusySaveId(null);
    }
  }

  async function handleRate(recipeId: string, value: number) {
    if (!token) return;

    setBusyRateId(recipeId);

    try {
      const updatedRecipe = await rateRecipe(recipeId, value, token);

      setRatedRecipes((prev) =>
        prev.map((recipe) =>
          recipe.id === recipeId
            ? {
                ...recipe,
                averageRating: updatedRecipe.averageRating,
                ratingsCount: updatedRecipe.ratingsCount,
                currentUserRating: updatedRecipe.currentUserRating ?? undefined,
              }
            : recipe,
        ),
      );
      showSuccess(t("ratingSavedSuccess"));
    } catch (err) {
      showApiError(err, t("ratingNotSaved"));
    } finally {
      setBusyRateId(null);
    }
  }

  if (!authLoading && !isLoggedIn) {
    return (
      <main className={styles.page}>
        <section className={styles.card}>
          <h1>{t("myRecipesNotAvailable")}</h1>
          <div className={styles.actions}>
            <Link href="/login">{t("login")}</Link>
          </div>
        </section>
      </main>
    );
  }

  const recipes = tab === "saved" ? savedRecipes : ratedRecipes;

  return (
    <main className={styles.page}>
      <header className={styles.pageHeader}>
        <div>
          <h1>{t("myRecipesTitle")}</h1>
          <p>{t("myRecipesDescription")}</p>
        </div>
      </header>

      <section className={styles.card}>
        <div className={styles.tabRow}>
          <button
            type="button"
            className={`${styles.tabBtn} ${tab === "saved" ? styles.tabBtnActive : ""}`}
            onClick={() => setTab("saved")}
          >
            {t("savedRecipes", { count: loading ? "…" : savedRecipes.length })}
          </button>
          <button
            type="button"
            className={`${styles.tabBtn} ${tab === "rated" ? styles.tabBtnActive : ""}`}
            onClick={() => setTab("rated")}
          >
            {t("ratedRecipes", { count: loading ? "…" : ratedRecipes.length })}
          </button>
          </div>

        {error ? <p className={styles.error}>{error}</p> : null}
        {loading ? <PageSpinner label={t("loadingMyRecipes")} /> : null}

        {!loading && (tab === "saved" || tab === "rated") && recipes.length === 0 ? (
          <p className={styles.muted}>
            {tab === "saved" ? t("noSavedRecipes") : t("noRatedRecipes")}
          </p>
        ) : null}

        {!loading && (tab === "saved" || tab === "rated") && recipes.length > 0 ? (
          <div className={styles.grid}>
            {recipes.map((recipe) => (
              <article key={recipe.id} className={`${styles.card} ${styles.recipeCard}`}>
                <Link href={`/recipes/${recipe.id}`}>
                  <h2>{recipe.title}</h2>
                  <p>{recipe.shortDescription}</p>
                  <RecipeTypeBadges types={recipe.types} maxVisible={3} />
                  {recipe.postedByRecommendedUser ? (
                    <p className={styles.recommendedLabel}>{t("recommendedAuthor")}</p>
                  ) : null}
                  {recipe.preparationTime || recipe.servings ? (
                    <div className={styles.meta}>
                      {recipe.preparationTime ? <span>{recipe.preparationTime}</span> : null}
                      {recipe.servings ? <span>{recipe.servings}</span> : null}
                    </div>
                  ) : null}
                  <div className={styles.cardRating}>
                    <StarRating
                      averageRating={recipe.averageRating}
                      ratingsCount={recipe.ratingsCount}
                      currentUserRating={recipe.currentUserRating}
                      interactive={tab === "rated"}
                      disabled={busyRateId === recipe.id}
                      onRate={(value) => handleRate(recipe.id, value)}
                      helperText={
                        tab === "rated"
                          ? recipe.currentUserRating
                            ? t("yourRating", { rating: recipe.currentUserRating })
                            : t("clickToRate")
                          : undefined
                      }
                    />
                  </div>
                </Link>
                <div className={styles.cardFooter}>
                  <Link href={`/profile/${recipe.author.id}`} className={styles.authorLink}>
                    <Avatar
                      name={recipe.author.username}
                      avatarUrl={recipe.author.avatarUrl}
                      className={styles.avatar}
                    />
                    <span>@{recipe.author.username}</span>
                  </Link>
                  <div className={styles.cardActions}>
                    <button
                      type="button"
                      className={`${styles.saveBtn} ${savedIds.includes(recipe.id) ? styles.saveBtnActive : ""}`}
                      disabled={collectionsLoading || busySaveId !== null || busyCollectionRecipeIds.length > 0}
                      onClick={() => handleToggleSave(recipe.id)}
                    >
                      {busySaveId === recipe.id
                        ? "..."
                        : savedIds.includes(recipe.id)
                          ? t("saved")
                          : t("save")}
                    </button>
                  </div>
                </div>
                {tab === "saved" ? (
                  <div className={styles.collectionPickerRow}>
                    <CollectionPicker recipeId={recipe.id} collections={collections} disabled={busySaveId !== null || busyCollectionRecipeIds.some((id) => id !== recipe.id)}
                      onOpen={loadCollections} loading={collectionsLoading}
                      onBusyChange={(busy) => setBusyCollectionRecipeIds((prev) => busy ? [...prev, recipe.id] : prev.filter((id) => id !== recipe.id))}
                      onCollectionChange={(updated) => setCollections((prev) => [...prev.filter((item) => item.id !== updated.id), updated])} />
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        ) : null}

      </section>
    </main>
  );
}
