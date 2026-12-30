"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { PageSpinner } from "../../../components/PageSpinner";
import { ApiError } from "../../../lib/api";
import { useAuth } from "../../../lib/auth";
import { useTranslation } from "../../../lib/useTranslation";
import pageStyles from "../../page.module.scss";
import styles from "./page.module.scss";

type Review = {
  id: string;
  rawText: string;
  recipeId: string;
  recipeTitle: string;
  submittedBy: { id: string; username: string };
};
type IngredientType = { id: string; name: string };

async function reviewRequest(token: string, body?: object) {
  const response = await fetch("/api/admin/ingredient-review", {
    method: body ? "PATCH" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new ApiError("Ingredient review request failed", response.status);
  return response.json();
}

function ReviewCard({ item, types, busy, onResolve }: {
  item: Review;
  types: IngredientType[];
  busy: boolean;
  onResolve: (id: string, action: "approve" | "reject", name?: string, variant?: string, typeId?: string) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [variant, setVariant] = useState("");
  const [typeId, setTypeId] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) onResolve(item.id, "approve", name, variant, typeId);
  }
  return (
    <article className={styles.review}>
      <p><strong>{t("ingredientReviewRawText")}:</strong> {item.rawText}</p>
      <p><Link href={`/recipes/${item.recipeId}`}>{item.recipeTitle}</Link> · {t("ingredientReviewSubmittedBy")}: @{item.submittedBy.username}</p>
      <form onSubmit={submit} className={styles.form}>
        <label>{t("ingredientReviewCanonicalName")}
          <input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label>{t("ingredientReviewVariant")}
          <input maxLength={120} value={variant} onChange={(event) => setVariant(event.target.value)} />
        </label>
        <label>{t("ingredientReviewType")}
          <select value={typeId} onChange={(event) => setTypeId(event.target.value)}>
            <option value="">{t("ingredientReviewNoType")}</option>
            {types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
          </select>
        </label>
        <div className={styles.actions}>
          <button type="submit" disabled={busy || !name.trim()}>{t("ingredientReviewApprove")}</button>
          <button type="button" disabled={busy} onClick={() => onResolve(item.id, "reject")}>{t("ingredientReviewReject")}</button>
        </div>
      </form>
    </article>
  );
}

export default function IngredientReviewPage() {
  const { user, token, isLoggedIn, authLoading, showApiError, showSuccess } = useAuth();
  const { t } = useTranslation();
  const [items, setItems] = useState<Review[]>([]);
  const [types, setTypes] = useState<IngredientType[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !user?.isAdmin) return;
    let active = true;
    reviewRequest(token).then((response) => {
      if (active) { setItems(response.items); setTypes(response.types); setLoadError(false); }
    }).catch((error) => {
      if (active) { setLoadError(true); showApiError(error, t("ingredientReviewLoadFailed")); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token, user?.isAdmin, showApiError, t]);

  async function resolve(id: string, action: "approve" | "reject", name?: string, variant?: string, typeId?: string) {
    if (!token) return;
    setBusyId(id);
    try {
      await reviewRequest(token, { id, action, name, variant, typeId });
      setItems((current) => current.filter((item) => item.id !== id));
      showSuccess(t("ingredientReviewSaved"));
    } catch (error) {
      showApiError(error, t("ingredientReviewSaveFailed"));
    } finally {
      setBusyId(null);
    }
  }

  if (!authLoading && (!isLoggedIn || !user?.isAdmin)) {
    return <main className={pageStyles.page}><section className={pageStyles.card}><h1>{t("profileNotAvailable")}</h1></section></main>;
  }
  return (
    <main className={pageStyles.page}>
      <header className={pageStyles.pageHeader}><div><h1>{t("ingredientReviewTitle")}</h1><p>{t("ingredientReviewDescription")}</p></div></header>
      <section className={pageStyles.card}>
        {loading ? <PageSpinner label={t("loadingCatalogIngredients")} /> : null}
        {!loading && loadError ? <p role="alert">{t("ingredientReviewLoadFailed")}</p> : null}
        {!loading && !loadError && items.length === 0 ? <p>{t("ingredientReviewEmpty")}</p> : null}
        {items.map((item) => <ReviewCard key={item.id} item={item} types={types} busy={busyId !== null} onResolve={resolve} />)}
      </section>
    </main>
  );
}
