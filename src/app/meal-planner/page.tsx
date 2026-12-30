"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Dropdown } from "@/components/Dropdown";
import { Icon } from "@/components/Icon";
import { PageSpinner } from "@/components/PageSpinner";
import { getRecipeCollections, getSavedRecipes } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  addDays,
  buildShoppingList,
  countPlannedMeals,
  createDateFromKey,
  createEmptyMealPlannerWeek,
  ensureMealPlannerWeek,
  getMealPlannerStorageKey,
  getPlannedRecipeIds,
  MEAL_PLANNER_SLOTS,
  MealPlannerSlot,
  MealPlannerWeek,
  startOfPlannerWeek,
  toDateKey,
} from "@/lib/meal-planner";
import { useTranslation } from "@/lib/useTranslation";
import { RecipeCollection, RecipeListItem } from "@/lib/types";
import sharedStyles from "../page.module.scss";
import styles from "./meal-planner.module.scss";

const TOTAL_WEEKLY_SLOTS = 7 * MEAL_PLANNER_SLOTS.length;
const SHOPPING_LIST_PREVIEW_LIMIT = 18;

export default function MealPlannerPage() {
  const { token, user, isLoggedIn, authLoading, showApiError, showSuccess } = useAuth();
  const { t, language } = useTranslation();
  const currentWeekStart = useMemo(() => toDateKey(startOfPlannerWeek(new Date())), []);
  const [weekStart, setWeekStart] = useState(currentWeekStart);
  const [savedRecipes, setSavedRecipes] = useState<RecipeListItem[]>([]);
  const [collections, setCollections] = useState<RecipeCollection[]>([]);
  const [weeks, setWeeks] = useState<Record<string, MealPlannerWeek>>({});
  const [loading, setLoading] = useState(true);
  const [plannerReady, setPlannerReady] = useState(false);
  const [error, setError] = useState("");
  const [collectionFilter, setCollectionFilter] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const collectionRequest = useRef(0);

  useEffect(() => {
    if (authLoading) return;
    if (!token || !isLoggedIn) {
      setSavedRecipes([]);
      setCollections([]);
      setCollectionFilter("all");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    let active = true;
    const requestRef = collectionRequest;
    getSavedRecipes(token)
      .then((saved) => {
        if (!active) return;
        setSavedRecipes(saved);
      })
      .catch((err) => {
        if (!active) return;
        const message = err instanceof Error ? err.message : t("cannotLoadRecipe");
        setError(message);
        showApiError(err, t("cannotLoadRecipe"));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; requestRef.current++; };
  }, [authLoading, isLoggedIn, showApiError, t, token]);

  async function loadCollections() {
    if (!token) return;
    const request = ++collectionRequest.current;
    try {
      const items = await getRecipeCollections(token);
      if (request !== collectionRequest.current) return;
      setCollections(items);
      setCollectionFilter((current) => current === "all" || items.some((item) => item.id === current) ? current : "all");
    } catch (err) {
      if (request === collectionRequest.current) showApiError(err, t("cannotLoadRecipe"));
    }
  }

  useEffect(() => {
    if (!user?.id || !isLoggedIn) {
      setWeeks({});
      setPlannerReady(false);
      return;
    }

    try {
      const savedValue = localStorage.getItem(getMealPlannerStorageKey(user.id));
      if (!savedValue) {
        setWeeks({});
        setPlannerReady(true);
        return;
      }

      const parsed = JSON.parse(savedValue) as { weeks?: Record<string, unknown> };
      const nextWeeks = Object.fromEntries(
        Object.entries(parsed?.weeks ?? {}).map(([storedWeekStart, storedWeek]) => [
          storedWeekStart,
          ensureMealPlannerWeek(storedWeek, storedWeekStart),
        ]),
      );
      setWeeks(nextWeeks);
    } catch {
      setWeeks({});
    } finally {
      setPlannerReady(true);
    }
  }, [isLoggedIn, user?.id]);

  useEffect(() => {
    if (!user?.id || !plannerReady) {
      return;
    }

    localStorage.setItem(
      getMealPlannerStorageKey(user.id),
      JSON.stringify({ weeks }),
    );
  }, [plannerReady, user?.id, weeks]);

  const currentWeek = useMemo(
    () => ensureMealPlannerWeek(weeks[weekStart], weekStart),
    [weekStart, weeks],
  );

  const recipeById = useMemo(
    () => new Map(savedRecipes.map((recipe) => [recipe.id, recipe])),
    [savedRecipes],
  );

  const selectedCollection = useMemo(
    () => collections.find((collection) => collection.id === collectionFilter) ?? null,
    [collectionFilter, collections],
  );

  const filteredRecipes = useMemo(() => {
    const normalizedQuery = searchInput.trim().toLocaleLowerCase();

    let baseList = savedRecipes;
    if (selectedCollection) {
      const recipeMap = new Map(savedRecipes.map((recipe) => [recipe.id, recipe]));
      baseList = selectedCollection.recipeIds
        .map((recipeId) => recipeMap.get(recipeId))
        .filter((recipe): recipe is RecipeListItem => Boolean(recipe));
    }

    const nextList = normalizedQuery
      ? baseList.filter((recipe) =>
          [recipe.title, recipe.shortDescription, ...recipe.ingredients]
            .join(" ")
            .toLocaleLowerCase()
            .includes(normalizedQuery),
        )
      : baseList;

    return [...nextList].sort((left, right) => left.title.localeCompare(right.title, language === "en" ? "en" : "sr"));
  }, [language, savedRecipes, searchInput, selectedCollection]);

  const plannedRecipeIds = useMemo(() => getPlannedRecipeIds(currentWeek), [currentWeek]);
  const plannedMealsCount = useMemo(() => countPlannedMeals(currentWeek), [currentWeek]);
  const uniqueRecipeCount = useMemo(() => new Set(plannedRecipeIds).size, [plannedRecipeIds]);
  const shoppingList = useMemo(() => buildShoppingList(currentWeek, savedRecipes), [currentWeek, savedRecipes]);

  const recipeUsage = useMemo(() => {
    const usageMap = new Map<string, number>();

    plannedRecipeIds.forEach((recipeId) => {
      usageMap.set(recipeId, (usageMap.get(recipeId) ?? 0) + 1);
    });

    return [...usageMap.entries()]
      .map(([recipeId, count]) => {
        const recipe = recipeById.get(recipeId);
        return recipe ? { recipe, count } : null;
      })
      .filter((item): item is { recipe: RecipeListItem; count: number } => Boolean(item))
      .sort((left, right) => {
        if (right.count !== left.count) {
          return right.count - left.count;
        }

        return left.recipe.title.localeCompare(right.recipe.title, language === "en" ? "en" : "sr");
      });
  }, [language, plannedRecipeIds, recipeById]);

  const weekRangeLabel = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(language === "en" ? "en-US" : "sr-RS", {
      day: "numeric",
      month: "short",
    });

    const start = createDateFromKey(weekStart);
    const end = addDays(start, 6);
    return `${formatter.format(start)} – ${formatter.format(end)}`;
  }, [language, weekStart]);

  const dayLabelFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(language === "en" ? "en-US" : "sr-RS", {
        weekday: "long",
        day: "numeric",
        month: "short",
      }),
    [language],
  );

  const slotLabels = useMemo<Record<MealPlannerSlot, string>>(
    () => ({
      breakfast: t("mealPlannerSlotBreakfast"),
      lunch: t("mealPlannerSlotLunch"),
      dinner: t("mealPlannerSlotDinner"),
      snack: t("mealPlannerSlotSnack"),
    }),
    [t],
  );

  function updateCurrentWeek(updater: (week: MealPlannerWeek) => MealPlannerWeek) {
    setWeeks((current) => {
      const baseWeek = ensureMealPlannerWeek(current[weekStart], weekStart);
      return {
        ...current,
        [weekStart]: updater(baseWeek),
      };
    });
  }

  function handleMealChange(dayDate: string, slot: MealPlannerSlot, recipeId: string) {
    updateCurrentWeek((week) => ({
      ...week,
      days: week.days.map((day) =>
        day.date === dayDate
          ? {
              ...day,
              meals: {
                ...day.meals,
                [slot]: recipeId || null,
              },
            }
          : day,
      ),
    }));
  }

  function handleNoteChange(dayDate: string, note: string) {
    updateCurrentWeek((week) => ({
      ...week,
      days: week.days.map((day) => (day.date === dayDate ? { ...day, note } : day)),
    }));
  }

  function handleClearDay(dayDate: string) {
    updateCurrentWeek((week) => ({
      ...week,
      days: week.days.map((day) =>
        day.date === dayDate
          ? {
              ...day,
              meals: {
                breakfast: null,
                lunch: null,
                dinner: null,
                snack: null,
              },
              note: "",
            }
          : day,
      ),
    }));
  }

  function handleClearWeek() {
    if (!window.confirm(t("mealPlannerClearWeekConfirm"))) {
      return;
    }

    setWeeks((current) => ({
      ...current,
      [weekStart]: createEmptyMealPlannerWeek(weekStart),
    }));
    showSuccess(t("mealPlannerWeekCleared"));
  }

  function moveWeek(offsetDays: number) {
    setWeekStart((current) => toDateKey(addDays(createDateFromKey(current), offsetDays)));
  }

  const pageHeader = (
    <header className={sharedStyles.pageHeader}>
      <div>
        <h1>{t("mealPlannerTitle")}</h1>
        <p>{t("mealPlannerDescription")}</p>
      </div>
    </header>
  );

  if (loading) {
    return (
      <main className={sharedStyles.page}>
        {pageHeader}
        <PageSpinner label={t("loadingMyRecipes")} size="lg" />
      </main>
    );
  }

  if (!isLoggedIn) {
    return (
      <main className={sharedStyles.page}>
        <section className={sharedStyles.card}>
          <h1>{t("mealPlannerTitle")}</h1>
          <p>{t("mealPlannerLoginRequired")}</p>
          <div className={sharedStyles.actions}>
            <Link href="/login">{t("login")}</Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className={sharedStyles.page}>
      {pageHeader}

      <section className={`${sharedStyles.card} ${styles.introCard}`}>
        <div>
          <strong>{t("mealPlannerLocalDraftTitle")}</strong>
          <p>{t("mealPlannerLocalDraftDescription")}</p>
        </div>
        <div className={styles.introMeta}>{t("mealPlannerWeekRange", { range: weekRangeLabel })}</div>
      </section>

      <section className={styles.statsGrid}>
        <article className={`${sharedStyles.card} ${styles.statCard}`}>
          <span className={styles.statLabel}>{t("mealPlannerPlannedMeals")}</span>
          <strong className={styles.statValue}>{plannedMealsCount}/{TOTAL_WEEKLY_SLOTS}</strong>
        </article>
        <article className={`${sharedStyles.card} ${styles.statCard}`}>
          <span className={styles.statLabel}>{t("mealPlannerUniqueRecipes")}</span>
          <strong className={styles.statValue}>{uniqueRecipeCount}</strong>
        </article>
        <article className={`${sharedStyles.card} ${styles.statCard}`}>
          <span className={styles.statLabel}>{t("mealPlannerIngredientsCount")}</span>
          <strong className={styles.statValue}>{shoppingList.length}</strong>
        </article>
      </section>

      <section className={`${sharedStyles.card} ${styles.controlsCard}`}>
        <div className={styles.weekNav}>
          <button type="button" className={sharedStyles.secondaryBtn} onClick={() => moveWeek(-7)}>
            <Icon name="arrowLeft" size={16} />
            {t("mealPlannerPreviousWeek")}
          </button>
          <div className={styles.weekSummary}>
            <strong>{t("mealPlannerCurrentWeek")}</strong>
            <span>{weekRangeLabel}</span>
          </div>
          <button type="button" className={sharedStyles.secondaryBtn} onClick={() => moveWeek(7)}>
            {t("mealPlannerNextWeek")}
            <Icon name="arrowRight" size={16} />
          </button>
        </div>

        <div className={styles.toolbarGrid}>
          <div className={styles.filterField}>
            <span>{t("mealPlannerCollectionFilter")}</span>
            <Dropdown label={t("mealPlannerCollectionFilter")} placeholder={t("mealPlannerAllCollections")}
              value={collectionFilter}
              options={[{ value: "all", label: t("mealPlannerAllCollections") }, ...collections.map((collection) => ({ value: collection.id, label: collection.name }))]}
              onChange={setCollectionFilter} onOpen={() => void loadCollections()} />
          </div>

          <label className={styles.filterField}>
            <span>{t("mealPlannerSearchLabel")}</span>
            <input
              type="search"
              value={searchInput}
              placeholder={t("mealPlannerSearchPlaceholder")}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </label>

          <div className={styles.toolbarActions}>
            <button type="button" className={sharedStyles.secondaryBtn} onClick={() => setWeekStart(currentWeekStart)}>
              {t("mealPlannerThisWeek")}
            </button>
            <button type="button" className={sharedStyles.secondaryBtn} onClick={handleClearWeek}>
              {t("mealPlannerClearWeek")}
            </button>
          </div>
        </div>

        <p className={styles.availableText}>
          {t("mealPlannerRecipesAvailable", { count: filteredRecipes.length })}
        </p>
      </section>

      {error ? <p className={sharedStyles.error}>{error}</p> : null}

      {savedRecipes.length === 0 ? (
        <section className={`${sharedStyles.card} ${styles.emptyCard}`}>
          <h2>{t("mealPlannerEmptySavedTitle")}</h2>
          <p>{t("mealPlannerEmptySavedDescription")}</p>
          <div className={sharedStyles.actions}>
            <Link href="/recipes">{t("recipes")}</Link>
          </div>
        </section>
      ) : null}

      {savedRecipes.length > 0 ? (
        <>
          {filteredRecipes.length === 0 ? (
            <section className={`${sharedStyles.card} ${styles.emptyCard}`}>
              <h2>{t("mealPlannerNoFilteredRecipesTitle")}</h2>
              <p>{t("mealPlannerNoFilteredRecipesDescription")}</p>
            </section>
          ) : null}

          <section className={styles.calendarGrid}>
            {currentWeek.days.map((day) => {
              const dayDate = createDateFromKey(day.date);
              const isToday = day.date === toDateKey(new Date());

              return (
                <article
                  key={day.date}
                  className={`${sharedStyles.card} ${styles.dayCard} ${isToday ? styles.dayCardToday : ""}`}
                >
                  <div className={styles.dayHeader}>
                    <div>
                      <strong>{dayLabelFormatter.format(dayDate)}</strong>
                      <p>{t("mealPlannerDaySummary", {
                        count: MEAL_PLANNER_SLOTS.reduce(
                          (count, slot) => count + (day.meals[slot] ? 1 : 0),
                          0,
                        ),
                      })}</p>
                    </div>
                    <button
                      type="button"
                      className={styles.clearDayButton}
                      onClick={() => handleClearDay(day.date)}
                    >
                      {t("clear")}
                    </button>
                  </div>

                  <div className={styles.slotList}>
                    {MEAL_PLANNER_SLOTS.map((slot) => {
                      const selectedRecipe = day.meals[slot] ? recipeById.get(day.meals[slot] ?? "") : undefined;
                      const selectableRecipes = selectedRecipe && !filteredRecipes.some((recipe) => recipe.id === selectedRecipe.id)
                        ? [selectedRecipe, ...filteredRecipes]
                        : filteredRecipes;

                      return (
                        <section key={`${day.date}-${slot}`} className={styles.slotCard}>
                          <div className={styles.slotHeader}>
                            <span className={styles.slotLabel}>{slotLabels[slot]}</span>
                            {selectedRecipe ? (
                              <Link href={`/recipes/${selectedRecipe.id}`}>{t("viewRecipe")}</Link>
                            ) : null}
                          </div>

                          <select
                            value={day.meals[slot] ?? ""}
                            onChange={(event) => handleMealChange(day.date, slot, event.target.value)}
                          >
                            <option value="">{t("mealPlannerChooseRecipe")}</option>
                            {selectableRecipes.map((recipe) => (
                              <option key={`${day.date}-${slot}-${recipe.id}`} value={recipe.id}>
                                {recipe.title}
                              </option>
                            ))}
                          </select>

                          {selectedRecipe ? (
                            <div className={styles.slotRecipeMeta}>
                              <strong>{selectedRecipe.title}</strong>
                              <p>{selectedRecipe.shortDescription}</p>
                            </div>
                          ) : (
                            <p className={styles.slotHint}>{t("mealPlannerSlotHint")}</p>
                          )}
                        </section>
                      );
                    })}
                  </div>

                  <label className={styles.noteField}>
                    <span>{t("mealPlannerDayNote")}</span>
                    <textarea
                      value={day.note}
                      placeholder={t("mealPlannerDayNotePlaceholder")}
                      onChange={(event) => handleNoteChange(day.date, event.target.value)}
                    />
                  </label>
                </article>
              );
            })}
          </section>

          <section className={styles.bottomGrid}>
            <article className={`${sharedStyles.card} ${styles.summaryCard}`}>
              <div className={styles.sectionHeader}>
                <div>
                  <h2>{t("mealPlannerShoppingListTitle")}</h2>
                  <p>{t("mealPlannerShoppingListDescription")}</p>
                </div>
              </div>

              {shoppingList.length === 0 ? (
                <p className={sharedStyles.muted}>{t("mealPlannerShoppingListEmpty")}</p>
              ) : (
                <ul className={styles.shoppingList}>
                  {shoppingList.slice(0, SHOPPING_LIST_PREVIEW_LIMIT).map((item) => (
                    <li key={item.ingredient}>
                      <div>
                        <strong>{item.ingredient}</strong>
                        <p>{item.recipeTitles.join(", ")}</p>
                      </div>
                      <span>{t("mealPlannerIngredientCount", { count: item.count })}</span>
                    </li>
                  ))}
                </ul>
              )}
            </article>

            <article className={`${sharedStyles.card} ${styles.summaryCard}`}>
              <div className={styles.sectionHeader}>
                <div>
                  <h2>{t("mealPlannerPlannedRecipesTitle")}</h2>
                  <p>{t("mealPlannerPlannedRecipesDescription")}</p>
                </div>
              </div>

              {recipeUsage.length === 0 ? (
                <p className={sharedStyles.muted}>{t("mealPlannerNothingPlanned")}</p>
              ) : (
                <ul className={styles.recipeUsageList}>
                  {recipeUsage.map(({ recipe, count }) => (
                    <li key={recipe.id}>
                      <div>
                        <strong>{recipe.title}</strong>
                        <p>{recipe.shortDescription}</p>
                      </div>
                      <span>{t("mealPlannerRecipeUsageCount", { count })}</span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          </section>
        </>
      ) : null}
    </main>
  );
}
