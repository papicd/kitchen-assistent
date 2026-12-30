"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { RecipeComment } from "@/lib/types";
import { useTranslation } from "@/lib/useTranslation";
import styles from "./page.module.scss";

type Props = {
  comment: RecipeComment;
  canEdit: boolean;
  canDelete: boolean;
  onSave: (text: string) => Promise<boolean>;
  onDelete: () => void;
};

function formatCommentDate(value: string, locale: "en" | "sr") {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return new Intl.DateTimeFormat(locale === "sr" ? "sr-RS" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function focusAtEnd(input: HTMLTextAreaElement | null) {
  if (!input) return;

  const end = input.value.length;
  input.focus();
  input.setSelectionRange(end, end);
  input.scrollTop = input.scrollHeight;
}

export function CommentItem({ comment, canEdit, canDelete, onSave, onDelete }: Props) {
  const { t, language } = useTranslation();
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);

  function closeForm() {
    setDraft(null);
    setReturnFocus(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (saving || !draft?.trim()) {
      return;
    }

    setSaving(true);
    const saved = await onSave(draft);
    setSaving(false);
    if (saved) closeForm();
  }

  return (
    <article className={`${styles.commentCard} ${comment.isRecipeOwner ? styles.ownerComment : ""}`}>
      <div className={styles.commentMeta}>
        <div>
          <Link href={`/profile/${comment.author.id}`} className={styles.commentAuthor}>
            {`@${comment.author.username}`}
          </Link>
          <p className={styles.commentDate}>
            {formatCommentDate(comment.createdAt, language)}
          </p>
        </div>
        {comment.isRecipeOwner ? (
          <span className={styles.ownerBadge}>{t("recipeOwner")}</span>
        ) : null}
      </div>
      {canEdit && draft !== null ? (
        <form className={styles.commentEditForm} onSubmit={handleSubmit}>
          <textarea
            ref={focusAtEnd}
            className={styles.commentInput}
            aria-label={t("editComment")}
            value={draft}
            maxLength={1000}
            rows={4}
            readOnly={saving}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className={styles.commentFormFooter}>
            <span className={styles.commentLimit}>{draft.length}/1000</span>
            <div className={styles.commentFormActions}>
              <button className={styles.commentCancel} type="button" onClick={closeForm} disabled={saving}>
                {t("cancel")}
              </button>
              <button className={styles.commentSubmit} type="submit" disabled={saving || !draft.trim()}>
                {saving ? t("saving") : t("save")}
              </button>
            </div>
          </div>
        </form>
      ) : (
        <>
          <p className={styles.commentText}>{comment.text}</p>
          {canEdit || canDelete ? (
            <div className={styles.commentActions}>
              {canEdit ? (
                <button
                  autoFocus={returnFocus}
                  className={styles.editBtn}
                  type="button"
                  aria-label={t("editComment")}
                  onClick={() => setDraft(comment.text)}
                >
                  {t("edit")}
                </button>
              ) : null}
              {canDelete ? (
                <button className={styles.deleteBtn} type="button" aria-label={t("deleteComment")} onClick={onDelete}>
                  {t("delete")}
                </button>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </article>
  );
}
