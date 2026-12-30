"use client";

import Link from "next/link";
import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { CollectionPicker, usePickerCollections } from "@/components/CollectionPicker";
import { PageSpinner } from "@/components/PageSpinner";
import { RecipeTypeBadges } from "@/components/RecipeTypeBadges";
import { StarRating } from "@/components/StarRating";
import {
  getRecipeTypes, getSavedRecipes,
  searchIngredients, searchRecipes, toggleSaveRecipe,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTranslation } from "@/lib/useTranslation";
import type { Ingredient, RecipeListItem, RecipeType } from "@/lib/types";
import styles from "./page.module.scss";

export default function FindPage() {
  const { token, isLoggedIn, showApiError, showSuccess } = useAuth();
  const { t } = useTranslation();
  const [ingredients, setIngredients] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [suggestions, setSuggestions] = useState<Ingredient[]>([]);
  const [suggestionState, setSuggestionState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const [types, setTypes] = useState<RecipeType[] | null>(null);
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [recipes, setRecipes] = useState<RecipeListItem[]>([]);
  const [searchState, setSearchState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [savedLoading, setSavedLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const { collections, setCollections, loadCollections, collectionsLoading, currentSession } = usePickerCollections(token, isLoggedIn);
  const [busyCollectionRecipeIds, setBusyCollectionRecipeIds] = useState<string[]>([]);
  const searchId = useRef(0);

  useEffect(() => {
    let active = true;
    getRecipeTypes().then((items) => { if (active) setTypes(items); })
      .catch((error) => { if (active) { setTypes([]); showApiError(error, t("searchFailed")); } });
    return () => { active = false; };
  }, [showApiError, t]);

  useEffect(() => {
    setSavingId(null);
    setBusyCollectionRecipeIds([]);
  }, [token, isLoggedIn]);

  useEffect(() => {
    let active = true;
    if (token && isLoggedIn) {
      setSavedLoading(true);
      getSavedRecipes(token)
        .then((saved) => {
          if (active) setSavedIds(saved.map((recipe) => recipe.id));
        })
        .catch((error) => { if (active) showApiError(error, t("searchFailed")); })
        .finally(() => { if (active) setSavedLoading(false); });
    } else {
      setSavedIds([]);
      setSavedLoading(false);
    }
    return () => { active = false; };
  }, [token, isLoggedIn, showApiError, t]);

  useEffect(() => {
    let active = true;
    const query = input.trim();
    if (!suggestionsOpen || query.length < 2) return () => { active = false; };
    const timeout = window.setTimeout(() => {
      setSuggestionState("loading");
      searchIngredients(query).then((items) => {
        if (active) { setSuggestions(items); setSuggestionState("ready"); setActiveSuggestion(-1); }
      }).catch(() => { if (active) { setSuggestions([]); setSuggestionState("error"); } });
    }, 250);
    return () => { active = false; window.clearTimeout(timeout); };
  }, [input, suggestionsOpen]);

  useEffect(() => {
    const id = ++searchId.current;
    if (!ingredients.length && !selectedTypes.length) return;
    let active = true;
    searchRecipes("", token, selectedTypes, ingredients).then((items) => {
      if (active && id === searchId.current) { setRecipes(items); setSearchState("ready"); }
    }).catch((error) => {
      if (active && id === searchId.current) {
        setSearchState("error");
        showApiError(error, t("searchFailed"));
      }
    });
    return () => { active = false; };
  }, [ingredients, selectedTypes, token, isLoggedIn, showApiError, t]);

  function addIngredient(value: string) {
    const name = value.trim().replace(/\s+/g, " ");
    if (!name) return;
    if (!ingredients.some((item) => item.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setSearchState("loading");
      setIngredients((current) => [...current, name]);
    }
    setInput("");
    setSuggestions([]);
    setSuggestionsOpen(false);
    setSuggestionState("idle");
    setActiveSuggestion(-1);
  }

  function removeIngredient(name: string) {
    setSearchState("loading");
    setIngredients((current) => current.filter((item) => item !== name));
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") { setSuggestionsOpen(false); setActiveSuggestion(-1); }
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && !suggestionsOpen && input.trim().length >= 2) {
      event.preventDefault();
      setSuggestions([]);
      setSuggestionState("idle");
      setActiveSuggestion(-1);
      setSuggestionsOpen(true);
      return;
    }
    if (event.key === "ArrowDown" && suggestionsOpen && suggestions.length) {
      event.preventDefault();
      setActiveSuggestion((current) => (current + 1) % suggestions.length);
    }
    if (event.key === "ArrowUp" && suggestionsOpen && suggestions.length) {
      event.preventDefault();
      setActiveSuggestion((current) => (current <= 0 ? suggestions.length - 1 : current - 1));
    }
    if (event.key === "Enter" && activeSuggestion >= 0 && suggestionsOpen) {
      event.preventDefault();
      addIngredient(suggestions[activeSuggestion].name);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    addIngredient(input);
  }

  async function handleSave(id: string) {
    if (!token) return;
    const valid = currentSession();
    setSavingId(id);
    try {
      const result = await toggleSaveRecipe(id, token);
      if (!valid()) return;
      setSavedIds((current) => result.saved ? [...new Set([...current, id])] : current.filter((item) => item !== id));
      if (!result.saved) {
        setCollections((prev) => prev.map((collection) => ({ ...collection, recipeIds: collection.recipeIds.filter((recipeId) => recipeId !== id) })));
      }
      showSuccess(t(result.saved ? "recipeSavedToCollection" : "recipeRemovedFromCollection"));
    } catch (error) { if (valid()) showApiError(error, t("saveFailed")); }
    finally { if (valid()) setSavingId(null); }
  }

  const hasCriteria = ingredients.length > 0 || selectedTypes.length > 0;
  const dropdownOpen = suggestionsOpen && input.trim().length >= 2;
  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}><Icon name="sparkles" size={15} /> {t("pantryEyebrow")}</span>
          <h1>{t("pantryTitle")}</h1>
          <p>{t("pantryIntro")}</p>
        </div>
        <div className={styles.heroIllustration} aria-hidden="true">
          <span className={styles.heroCircle}><Icon name="chefHat" size={70} strokeWidth={1.2} /></span>
          <span className={styles.heroSparkle}><Icon name="sparkles" size={30} /></span>
        </div>
      </header>

      <div className={styles.workspace}>
        <aside className={styles.pantry}>
          <div className={styles.sectionLabel}><span>01</span> {t("pantryStep")}</div>
          <h2>{t("pantryHeading")}</h2>
          <p className={styles.help}>{t("pantryHelp")}</p>
          <form onSubmit={handleSubmit} className={styles.ingredientForm}>
            <label className={styles.srOnly} htmlFor="ingredient-search">{t("pantryAddIngredient")}</label>
            <div className={styles.inputWrap}>
              <Icon name="search" size={19} />
              <input id="ingredient-search" value={input} placeholder={t("pantryPlaceholder")} autoComplete="off"
                role="combobox" aria-autocomplete="list" aria-expanded={dropdownOpen} aria-controls="ingredient-suggestions"
                aria-activedescendant={dropdownOpen && activeSuggestion >= 0 ? `ingredient-option-${activeSuggestion}` : undefined}
                onFocus={() => { setSuggestions([]); setSuggestionState("idle"); setActiveSuggestion(-1); setSuggestionsOpen(true); }}
                onBlur={() => setSuggestionsOpen(false)}
                onKeyDown={handleInputKeyDown}
                onChange={(event) => {
                  setInput(event.target.value); setSuggestions([]); setSuggestionState("idle");
                  setSuggestionsOpen(true); setActiveSuggestion(-1);
                }} />
              {dropdownOpen ? <div className={styles.dropdown}>
                {suggestionState === "loading" || suggestionState === "idle" ? <p role="status">{t("pantrySuggestionsLoading")}</p> : null}
                {suggestionState === "error" ? <p role="alert">{t("pantrySuggestionsError")}</p> : null}
                {suggestionState === "ready" && !suggestions.length ? <p>{t("pantrySuggestionsEmpty")}</p> : null}
                <ul role="listbox" id="ingredient-suggestions">
                  {suggestions.map((item, index) => <li role="option" aria-selected={index === activeSuggestion} id={`ingredient-option-${index}`} key={item.id}>
                    <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => addIngredient(item.name)}>
                      <span>{item.name}</span><Icon name="plus" size={16} />
                    </button>
                  </li>)}
                </ul>
              </div> : null}
            </div>
            <button type="submit" className={styles.addButton} disabled={!input.trim()}><Icon name="plus" size={18} /><span>{t("pantryAdd")}</span></button>
          </form>

          <div className={styles.pantryListHeader}>
            <div><h3>{t("pantryYourIngredients")}</h3><span>{t("pantryIngredientsCount", { count: ingredients.length })}</span></div>
            {ingredients.length ? <button type="button" onClick={() => { setSearchState("loading"); setIngredients([]); }}>{t("pantryClear")}</button> : null}
          </div>
          {ingredients.length ? <div className={styles.chips}>
            {ingredients.map((name) => <button type="button" key={name} onClick={() => removeIngredient(name)} aria-label={t("pantryRemove", { name })}>
              {name}<Icon name="close" size={14} />
            </button>)}
          </div> : <p className={styles.pantryEmpty}>{t("pantryEmpty")}</p>}
          <div className={styles.tip}><span><Icon name="sparkles" size={20} /></span><div><strong>{t("pantryTipTitle")}</strong><p>{t("pantryTip")}</p></div></div>
        </aside>

        <section className={styles.results} aria-label={t("pantryResults")}>
          <div className={styles.resultsHeader}>
            <div><div className={styles.sectionLabel}><span>02</span> {t("findTitle")}</div>
              <h2>{t("pantryResults")}</h2><p>{t("pantryResultsHint")}</p></div>
            {hasCriteria && searchState === "ready" ? <span className={styles.resultCount}>{t("pantryResultsCount", { count: recipes.length })}</span> : null}
          </div>
          <div className={styles.filters} aria-label={t("recipeTypesLabel")}>
            <button type="button" className={!selectedTypes.length ? styles.filterActive : ""} aria-pressed={!selectedTypes.length}
              onClick={() => { if (selectedTypes.length) { setSearchState("loading"); setSelectedTypes([]); } }}>{t("pantryAllTypes")}</button>
            {!types ? <PageSpinner label={t("loadingRecipeTypes")} size="sm" /> : types.map((type) => <button type="button" key={type.id} aria-pressed={selectedTypes.includes(type.id)}
              className={selectedTypes.includes(type.id) ? styles.filterActive : ""}
              onClick={() => { setSearchState("loading"); setSelectedTypes((current) => current.includes(type.id) ? current.filter((id) => id !== type.id) : [...current, type.id]); }}>
              {type.name}
            </button>)}
          </div>
          {!hasCriteria ? <div className={styles.emptyState}><span><Icon name="chefHat" size={42} /></span><h3>{t("pantryStart")}</h3><p>{t("pantryStartHint")}</p></div> :
            searchState === "loading" ? <PageSpinner label={t("loadingRecipes")} /> :
            searchState === "ready" && !recipes.length ? <div className={styles.emptyState}><span><Icon name="search" size={36} /></span><h3>{t("pantryNoResults")}</h3><p>{t("pantryNoResultsHint")}</p></div> : null}
          {hasCriteria && searchState === "ready" && recipes.length > 0 ? <div className={styles.grid}>
            {recipes.map((recipe) => {
              const image = recipe.media?.find((item) => item.type === "image" && item.url)?.url;
              return <article className={styles.recipe} key={recipe.id}>
                <Link href={`/recipes/${recipe.id}`} className={styles.recipeLink}>
                  <div className={styles.recipeImage}><Icon name="chefHat" size={40} />{image ? <img loading="lazy" src={image} alt="" onError={(event) => { event.currentTarget.hidden = true; }} /> : null}
                    {ingredients.length > 0 ? <span className={styles.matchBadge}><Icon name="checkCircle" size={14} /> {t("matches", { count: recipe.matchedGroceries ?? 0 })}</span> : null}
                  </div>
                  <div className={styles.recipeBody}><RecipeTypeBadges types={recipe.types} maxVisible={2} /><h3>{recipe.title}</h3><p>{recipe.shortDescription}</p>
                    <div className={styles.recipeMeta}><StarRating averageRating={recipe.averageRating} ratingsCount={recipe.ratingsCount} />
                      {recipe.preparationTime ? <span><Icon name="clock" size={15} /> {recipe.preparationTime}</span> : null}</div>
                  </div>
                </Link>
                <div className={styles.cardFooter}><Link href={`/profile/${recipe.author.id}`}>@{recipe.author.username}</Link>
                  {isLoggedIn ? <button type="button" aria-pressed={savedIds.includes(recipe.id)} disabled={savedLoading || collectionsLoading || savingId !== null || busyCollectionRecipeIds.length > 0} onClick={() => void handleSave(recipe.id)}>
                    <Icon name="bookmark" size={16} /> {savingId === recipe.id ? "..." : t(savedIds.includes(recipe.id) ? "saved" : "save")}
                  </button> : null}
                </div>
                {isLoggedIn ? <div className={styles.collectionRow}>
                  <CollectionPicker recipeId={recipe.id} collections={collections} disabled={savedLoading || savingId !== null || busyCollectionRecipeIds.some((id) => id !== recipe.id)}
                    onOpen={loadCollections} loading={collectionsLoading}
                    onBusyChange={(busy) => setBusyCollectionRecipeIds((prev) => busy ? [...prev, recipe.id] : prev.filter((id) => id !== recipe.id))}
                    onCollectionChange={(updated) => setCollections((prev) => [...prev.filter((item) => item.id !== updated.id), updated])}
                    onAdded={() => setSavedIds((prev) => [...new Set([...prev, recipe.id])])} />
                </div> : null}
              </article>;
            })}
          </div> : null}
        </section>
      </div>
    </main>
  );
}
