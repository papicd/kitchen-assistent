"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { CollectionPicker, usePickerCollections } from "@/components/CollectionPicker";
import { PageSpinner } from "@/components/PageSpinner";
import { RecipeTypeBadges } from "@/components/RecipeTypeBadges";
import { StarRating } from "@/components/StarRating";
import {
  addRecipeComment,
  deleteRecipe,
  deleteRecipeComment,
  getRecipe,
  getSavedRecipes,
  rateRecipe,
  toggleSaveRecipe,
  updateRecipeComment,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTranslation } from "@/lib/useTranslation";
import { RecipeDetails } from "@/lib/types";
import pageStyles from "../../page.module.scss";
import { CommentItem } from "./CommentItem";
import styles from "./page.module.scss";

function toEmbedUrl(url: string) {
  if (url.includes("youtube.com/watch?v=")) {
    return url.replace("watch?v=", "embed/");
  }

  if (url.includes("youtu.be/")) {
    return url.replace("youtu.be/", "youtube.com/embed/");
  }

  return url;
}

function isYoutubeUrl(url: string) {
  return url.includes("youtube.com/") || url.includes("youtu.be/");
}

function isPdfUrl(url: string) {
  return url.startsWith("data:application/pdf") || url.toLowerCase().includes(".pdf");
}

function renderStepTextWithFormatting(text: string) {
  const fragments = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).filter(Boolean);
  return fragments.map((fragment, index) => {
    if (fragment.startsWith("**") && fragment.endsWith("**")) {
      return <strong key={`b-${index}`}>{fragment.slice(2, -2).replace(/\s+/g, " ").trim()}</strong>;
    }

    if (fragment.startsWith("*") && fragment.endsWith("*")) {
      return <em key={`i-${index}`}>{fragment.slice(1, -1).replace(/\s+/g, " ").trim()}</em>;
    }

    return <span key={`t-${index}`}>{fragment.replace(/\s+/g, " ")}</span>;
  });
}

function extractStepOrder(text: string) {
  const trimmed = text.trim();
  const boldMatch = trimmed.match(/^\*\*([\s\S]+)\*\*$/);
  const unwrapped = boldMatch ? boldMatch[1].trim() : trimmed;
  const orderMatch = unwrapped.match(/^(\d+)[.)]?\s*(.*)$/);

  if (!orderMatch) {
    return { order: null as number | null, text: unwrapped, isBold: Boolean(boldMatch) };
  }

  return {
    order: Number(orderMatch[1]),
    text: orderMatch[2].trim(),
    isBold: Boolean(boldMatch),
  };
}

export default function RecipeDetailsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, token, isLoggedIn, authLoading, showApiError, showSuccess } = useAuth();
  const { t } = useTranslation();
  const [recipe, setRecipe] = useState<RecipeDetails | null>(null);
  const [error, setError] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [ratingLoading, setRatingLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [savedLoading, setSavedLoading] = useState(true);
  const { collections, setCollections, loadCollections, collectionsLoading, currentSession } = usePickerCollections(token, isLoggedIn, params.id);
  const [addingToCollection, setAddingToCollection] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [commentLoading, setCommentLoading] = useState(false);
  const [commentToDelete, setCommentToDelete] = useState<string | null>(null);
  const [deletingComment, setDeletingComment] = useState(false);

  useEffect(() => {
    setSaving(false);
    setAddingToCollection(false);
  }, [token, isLoggedIn, params.id]);

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    getRecipe(params.id, token)
      .then((result) => {
        if (active) { setRecipe(result); setError(""); }
      })
      .catch((detailsError) => {
        if (!active) return;
        setError(
          detailsError instanceof Error
            ? detailsError.message
            : t("cannotLoadRecipe"),
        );
        showApiError(detailsError, t("cannotLoadRecipe"));
      });
    return () => { active = false; };
  }, [authLoading, params.id, showApiError, token, t]);

  useEffect(() => {
    let active = true;
    if (!token || !isLoggedIn) {
      setIsSaved(false);
      setSavedLoading(false);
      return () => { active = false; };
    }

    setSavedLoading(true);
    getSavedRecipes(token)
      .then((savedRecipes) => {
        if (!active) return;
        setIsSaved(savedRecipes.some((entry) => entry.id === params.id));
      })
      .catch((err) => {
        if (!active) return;
        setIsSaved(false);
        showApiError(err, t("collectionAddRecipeFailed"));
      })
      .finally(() => { if (active) setSavedLoading(false); });
    return () => { active = false; };
  }, [isLoggedIn, params.id, token, showApiError, t]);

  async function handleDelete() {
    if (!token) return;
    setDeleting(true);
    try {
      await deleteRecipe(params.id, token);
      showSuccess(t("recipeDeletedSuccess"));
      router.push("/recipes");
    } catch (err) {
      setShowConfirm(false);
      showApiError(err, t("deleteError"));
    } finally {
      setDeleting(false);
    }
  }

  async function handleRate(value: number) {
    if (!token) {
      return;
    }

    setRatingLoading(true);
    setError("");

    try {
      const updatedRecipe = await rateRecipe(params.id, value, token);
      setRecipe(updatedRecipe);
      showSuccess(t("ratingSavedSuccess"));
    } catch (err) {
      showApiError(err, t("ratingError"));
    } finally {
      setRatingLoading(false);
    }
  }

  async function handleSaveToggle() {
    if (!token) {
      return;
    }

    const valid = currentSession();
    setSaving(true);

    try {
      const result = await toggleSaveRecipe(params.id, token);
      if (!valid()) return;
      setIsSaved(result.saved);
      if (!result.saved) {
        setCollections((prev) => prev.map((collection) => ({ ...collection, recipeIds: collection.recipeIds.filter((id) => id !== params.id) })));
      }
      showSuccess(t(result.saved ? "recipeSavedToCollection" : "recipeRemovedFromCollection"));
    } catch (err) {
      if (valid()) showApiError(err, t("saveFailed"));
    } finally {
      if (valid()) setSaving(false);
    }
  }

  async function handleCommentSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!token || !commentText.trim()) {
      return;
    }

    setCommentLoading(true);
    setError("");

    try {
      const updatedRecipe = await addRecipeComment(params.id, commentText, token);
      setRecipe(updatedRecipe);
      setCommentText("");
      showSuccess(t("commentPublishedSuccess"));
    } catch (err) {
      showApiError(err, t("commentError"));
    } finally {
      setCommentLoading(false);
    }
  }

  async function handleCommentUpdate(commentId: string, text: string) {
    if (!token) return false;
    try {
      const updatedRecipe = await updateRecipeComment(params.id, commentId, text, token);
      setRecipe(updatedRecipe);
      showSuccess(t("commentUpdatedSuccess"));
      return true;
    } catch (err) {
      showApiError(err, t("commentError"));
      return false;
    }
  }

  async function handleCommentDelete() {
    if (!token || !commentToDelete) return;
    setDeletingComment(true);
    try {
      const updatedRecipe = await deleteRecipeComment(params.id, commentToDelete, token);
      setRecipe(updatedRecipe);
      showSuccess(t("commentDeletedSuccess"));
    } catch (err) {
      showApiError(err, t("deleteError"));
    } finally {
      setCommentToDelete(null);
      setDeletingComment(false);
    }
  }

  const canDelete =
    recipe && user && (user.isAdmin || recipe.createdBy === user.id);
  const canRate = recipe && user && recipe.createdBy !== user.id;
  const recipeImages = recipe?.media?.filter((item) => item.type === "image") ?? [];

  return (
    <>
      {showConfirm ? (
        <ConfirmDialog
          title={t('deleteRecipeTitle')}
          description={t('deleteRecipeConfirm', { title: recipe?.title || '' })}
          confirmLabel={t('deleteRecipeButton')}
          loading={deleting}
          onConfirm={handleDelete}
          onCancel={() => setShowConfirm(false)}
        />
      ) : null}
      {commentToDelete ? (
        <ConfirmDialog
          title={t("deleteComment")}
          description={t("deleteCommentConfirm")}
          loading={deletingComment}
          onConfirm={handleCommentDelete}
          onCancel={() => setCommentToDelete(null)}
        />
      ) : null}

      <main className={`${pageStyles.page} ${styles.pageShell}`}>
        {error ? <p className={pageStyles.error}>{error}</p> : null}
        {!recipe && !error ? (
          <PageSpinner fullPage label={t('loadingRecipeDetails')} />
        ) : null}
        {recipe ? (
          <article className={styles.recipeCard}>
            <nav className={styles.breadcrumb} aria-label={t("recipesTitle")}>
              <Link href="/recipes">{t("recipesTitle")}</Link>
              <span aria-hidden="true"> / </span>
              <span aria-current="page">{recipe.title}</span>
            </nav>
            <header className={styles.hero}>
              {recipeImages[0] ? (
                <img
                  src={recipeImages[0].url}
                  alt={t("recipePhotoAlt", { index: 1 })}
                  className={styles.heroImage}
                />
              ) : null}
              <div className={styles.tagRow}>
                <span className={styles.tag}>{t('detailedRecipe')}</span>
                {recipe.postedByRecommendedUser ? (
                  <span className={styles.recommendedTag}>{t('recommendedAuthor')}</span>
                ) : null}
              </div>
              <div className={styles.titleRow}>
                <h1 className={styles.title}>{recipe.title}</h1>
                <div className={styles.actions}>
                  {isLoggedIn ? <button className={styles.saveBtn} type="button" onClick={handleSaveToggle} disabled={savedLoading || collectionsLoading || saving || addingToCollection} aria-pressed={isSaved}>
                    {saving ? "..." : isSaved ? t('saved') : t('save')}
                  </button> : null}
                  {isLoggedIn ? (
                    <div className={styles.collectionPickerRow}>
                      <CollectionPicker recipeId={params.id} collections={collections} disabled={savedLoading || saving}
                        onOpen={loadCollections} loading={collectionsLoading}
                        onBusyChange={setAddingToCollection}
                        onCollectionChange={(updated) => setCollections((prev) => [...prev.filter((item) => item.id !== updated.id), updated])}
                        onAdded={() => setIsSaved(true)} />
                    </div>
                  ) : null}
                  {canDelete ? (
                    <>
                      <Link href={`/edit-recipe/${params.id}`} className={styles.editBtn}>
                        {t('edit')}
                      </Link>
                      <button
                        className={styles.deleteBtn}
                        type="button"
                        onClick={() => setShowConfirm(true)}
                      >
                        {t('deleteRecipeButton')}
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
              <RecipeTypeBadges types={recipe.types} />
              {recipe.shortDescription ? <p className={styles.lead}>{recipe.shortDescription}</p> : null}
              {recipe.description && recipe.description !== recipe.shortDescription ? <p className={styles.lead}>{recipe.description}</p> : null}
              <div className={styles.metaGrid}>
                {recipe.preparationTime ? (
                  <article className={styles.metaCard}>
                    <p className={styles.metaLabel}>{t('preparationTimeLabel')}</p>
                    <p className={styles.metaValue}>{recipe.preparationTime}</p>
                  </article>
                ) : null}
                {recipe.servings ? (
                  <article className={styles.metaCard}>
                    <p className={styles.metaLabel}>{t('servingsLabel')}</p>
                    <p className={styles.metaValue}>{recipe.servings}</p>
                  </article>
                ) : null}
                <article className={styles.metaCard}>
                  <p className={styles.metaLabel}>{t("category")}</p>
                  <p className={styles.metaValue}>
                    {recipe.types.length > 0
                      ? recipe.types.map((type) => type.name).join(", ")
                      : t("noRecipeTypes")}
                  </p>
                </article>
              </div>
              <div className={styles.ratingBlock}>
                <StarRating
                  averageRating={recipe.averageRating}
                  ratingsCount={recipe.ratingsCount}
                  currentUserRating={recipe.currentUserRating}
                  interactive={Boolean(canRate)}
                  disabled={ratingLoading}
                  onRate={handleRate}
                  helperText={
                    canRate
                      ? ratingLoading
                        ? t('savingRating')
                        : recipe.currentUserRating
                          ? t('yourRating', { rating: recipe.currentUserRating })
                          : t('ratingHelper')
                      : isLoggedIn ? t('authorCannotRate') : undefined
                  }
                />
                {!isLoggedIn ? <p className={styles.guestPrompt}>
                  {t("loginToRate")} <Link href="/login">{t("login")}</Link> · <Link href="/signup">{t("register")}</Link>
                </p> : null}
              </div>
            </header>

            <div className={styles.content}>
              {recipeImages.length > 1 ? (
                <section className={styles.section}>
                  <h2 className={styles.sectionTitle}>{t('photos')}</h2>
                  <div className={styles.mediaGrid}>
                    {recipeImages.slice(1).map((item, idx) => (
                      <div key={`${item.url}-${idx}`} className={styles.mediaItem}>
                        <img
                          src={item.url}
                          alt={t("recipePhotoAlt", { index: idx + 2 })}
                          className={styles.mediaImage}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              <section className={styles.section}>
                <h2 className={styles.sectionTitle}>{t('ingredients')}</h2>
                <ul className={styles.ingredients}>
                  {recipe.ingredients.map((ingredient, idx) => (
                    <li key={`${ingredient}-${idx}`}>
                      <span className={styles.bullet}>✓</span>
                      <span>{ingredient}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className={styles.section}>
                <h2 className={styles.sectionTitle}>{t('preparationSteps')}</h2>
                <ol className={styles.steps}>
                  {recipe.steps.map((step, idx) => {
                    const parsedStep = extractStepOrder(step);

                    return (
                      <li
                        key={`${step}-${idx}`}
                        className={parsedStep.order !== null ? styles.stepHeading : ""}
                      >
                        <span
                          className={`${styles.stepNumber} ${parsedStep.order !== null ? "" : styles.stepNumberHidden}`}
                        >
                          {parsedStep.order !== null ? parsedStep.order : ""}
                        </span>
                        <span className={styles.stepText}>
                          {renderStepTextWithFormatting(parsedStep.text)}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </section>

              {recipe.media && (recipe.media.some(item => item.type === "video") || recipe.media.some(item => isPdfUrl(item.url)) || recipe.media.some(item => isYoutubeUrl(item.url))) ? (
                <section className={styles.section}>
                  <h2 className={styles.sectionTitle}>{t('videosAndContent')}</h2>
                  <div className={styles.mediaGrid}>
                    {recipe.media.filter(item => item.type !== "image").map((item, idx) => (
                      <div key={`${item.url}-${idx}`} className={styles.mediaItem}>
                        {item.type === "pdf" || isPdfUrl(item.url) ? (
                          <div className={styles.pdfWrap}>
                            <iframe src={item.url} title={t("pdfDocumentTitle", { index: idx + 1 })} className={styles.pdfFrame} />
                            <a href={item.url} target="_blank" rel="noopener noreferrer" className={styles.pdfLink}>
                              {t('openPdfNewTab')}
                            </a>
                          </div>
                        ) : isYoutubeUrl(item.url) ? (
                          <div className={styles.videoWrap}>
                            <iframe
                              src={toEmbedUrl(item.url)}
                              title={t("recipeVideoTitle", { index: idx + 1 })}
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                            />
                          </div>
                        ) : (
                          <video
                            className={styles.videoPlayer}
                            controls
                            playsInline
                            preload="metadata"
                            src={item.url}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}


              {recipe.links && recipe.links.length > 0 ? (
                <section className={styles.section}>
                  <h2 className={styles.sectionTitle}>{t('usefulLinks')}</h2>
                  <ul className={styles.links}>
                    {recipe.links.map((link, idx) => (
                      <li key={`${link.url}-${idx}`}>
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.linkCard}
                        >
                          <span>{link.label}</span>
                          <span>{t('open')}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              <section className={styles.section}>
                <div className={styles.commentsHeader}>
                  <div>
                    <h2 className={styles.sectionTitle}>{t("comments")}</h2>
                    <p className={styles.commentsHint}>{t("commentsHint")}</p>
                  </div>
                  <span className={styles.commentCount}>
                    {t("commentsCount", { count: recipe.comments.length })}
                  </span>
                </div>

                {isLoggedIn ? <form className={styles.commentForm} onSubmit={handleCommentSubmit}>
                  <label htmlFor="comment" className={styles.commentLabel}>
                    {t("addComment")}
                  </label>
                  <textarea
                    id="comment"
                    className={styles.commentInput}
                    value={commentText}
                    maxLength={1000}
                    rows={4}
                    placeholder={t("commentPlaceholder")}
                    onChange={(event) => setCommentText(event.target.value)}
                  />
                  <div className={styles.commentFormFooter}>
                    <span className={styles.commentLimit}>
                      {commentText.length}/1000
                    </span>
                    <button
                      className={styles.commentSubmit}
                      type="submit"
                      disabled={commentLoading || !commentText.trim()}
                    >
                      {commentLoading ? t("saving") : t("publishComment")}
                    </button>
                  </div>
                </form> : <p className={styles.guestPrompt}>
                  {t("loginToComment")} <Link href="/login">{t("login")}</Link> · <Link href="/signup">{t("register")}</Link>
                </p>}

                <div className={styles.commentList}>
                  {recipe.comments.length === 0 ? (
                    <p className={styles.noComments}>{t("noComments")}</p>
                  ) : (
                    recipe.comments.map((comment) => {
                      const isOwn = comment.author.id === user?.id;

                      return (
                        <CommentItem
                          key={comment.id}
                          comment={comment}
                          canEdit={isOwn}
                          canDelete={isOwn || Boolean(user?.isAdmin)}
                          onSave={(text) => handleCommentUpdate(comment.id, text)}
                          onDelete={() => setCommentToDelete(comment.id)}
                        />
                      );
                    })
                  )}
                </div>
              </section>
            </div>
          </article>
        ) : null}
      </main>
    </>
  );
}
