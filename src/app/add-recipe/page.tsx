"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChangeEvent,
  ClipboardEvent,
  DragEvent,
  FormEvent,
  KeyboardEvent,
  ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Icon, IconName } from "../../components/Icon";
import { IngredientAutocomplete } from "../../components/IngredientAutocomplete";
import { PageSpinner } from "../../components/PageSpinner";
import { RecipeTypeBadges } from "../../components/RecipeTypeBadges";
import { RecipeTypeMultiSelect } from "../../components/RecipeTypeMultiSelect";
import { SuccessDialog } from "../../components/SuccessDialog";
import { createRecipe, getRecipeTypes } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { Media, RecipeType } from "../../lib/types";
import { useTranslation } from "../../lib/useTranslation";
import styles from "./page.module.scss";

type MediaType = Media["type"];
type ListKind = "ingredient" | "step";
type SectionId = "basics" | "ingredients" | "steps" | "details" | "media" | "links";
type Row = { id: number; value: string };
type MediaEntry = Media & { id: number };
type LinkEntry = { id: number; label: string; url: string };

const MEDIA_TYPES: MediaType[] = ["image", "video", "pdf"];
const MEDIA_ICONS: Record<MediaType, IconName> = { image: "image", video: "video", pdf: "fileText" };
const INGREDIENT_PREFIX = /^\s*(?:[-*•·]|\d+[.)])\s+/;
const STEP_PREFIX = /^\s*(?:[-*•·]|\d+[.)]|(?:step|korak)\s*\d+[:.)]?)\s+/i;

let idSeed = 0;

function nextId() {
  idSeed += 1;
  return idSeed;
}

function createRow(value = ""): Row {
  return { id: nextId(), value };
}

function splitPastedLines(text: string, prefix: RegExp) {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(prefix, "").trim())
    .filter(Boolean);
}

function detectFileMediaType(file: File): MediaType | null {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  if (file.type === "application/pdf") return "pdf";
  return null;
}

function guessMediaTypeFromUrl(url: string): MediaType | null {
  const value = url.trim().toLowerCase();

  if (value.startsWith("data:application/pdf") || /\.pdf([?#]|$)/.test(value)) return "pdf";
  if (
    value.startsWith("data:video/") ||
    /(youtube\.com|youtu\.be|vimeo\.com)/.test(value) ||
    /\.(mp4|webm|mov|m4v|ogv)([?#]|$)/.test(value)
  ) {
    return "video";
  }
  if (value.startsWith("data:image/") || /\.(png|jpe?g|gif|webp|avif|svg)([?#]|$)/.test(value)) return "image";
  return null;
}

function autoResize(element: HTMLTextAreaElement) {
  element.style.height = "auto";
  element.style.height = `${element.scrollHeight}px`;
}

type FormSectionProps = {
  id: SectionId;
  step: number;
  icon: IconName;
  title: string;
  hint?: string;
  badge: { label: string; required: boolean };
  complete?: boolean;
  invalid?: boolean;
  children: ReactNode;
};

function FormSection({ id, step, icon, title, hint, badge, complete, invalid, children }: FormSectionProps) {
  return (
    <section
      id={`section-${id}`}
      className={`${styles.section} ${invalid ? styles.sectionInvalid : ""}`}
      aria-labelledby={`section-${id}-title`}
    >
      <header className={styles.sectionHeader}>
        <span className={`${styles.sectionIcon} ${complete ? styles.sectionIconDone : ""}`} aria-hidden="true">
          <Icon name={complete ? "check" : icon} size={20} strokeWidth={complete ? 2.6 : 1.8} />
        </span>
        <div className={styles.sectionHeading}>
          <div className={styles.sectionTitleRow}>
            <h2 id={`section-${id}-title`} className={styles.sectionTitle}>
              {title}
            </h2>
            <span className={`${styles.tag} ${badge.required ? styles.tagRequired : styles.tagOptional}`}>
              {badge.label}
            </span>
          </div>
          {hint ? <p className={styles.sectionHint}>{hint}</p> : null}
        </div>
        <span className={styles.sectionStep} aria-hidden="true">
          {String(step).padStart(2, "0")}
        </span>
      </header>
      <div className={styles.sectionBody}>{children}</div>
    </section>
  );
}

export default function AddRecipePage() {
  const router = useRouter();
  const { token, isLoggedIn, authLoading, showApiError, showSuccess } = useAuth();
  const { t } = useTranslation();

  const [title, setTitle] = useState("");
  const [shortDescription, setShortDescription] = useState("");
  const [description, setDescription] = useState("");
  const [preparationTime, setPreparationTime] = useState("");
  const [servings, setServings] = useState("");
  const [ingredientRows, setIngredientRows] = useState<Row[]>(() => [createRow()]);
  const [stepRows, setStepRows] = useState<Row[]>(() => [createRow()]);

  const [recipeTypes, setRecipeTypes] = useState<RecipeType[]>([]);
  const [typesLoading, setTypesLoading] = useState(false);
  const [typesError, setTypesError] = useState("");
  const [selectedTypeIds, setSelectedTypeIds] = useState<string[]>([]);
  const selectedTypeIdsRef = useRef<string[]>([]);
  const typesRequestRef = useRef(0);

  const [mediaItems, setMediaItems] = useState<MediaEntry[]>([]);
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaType, setMediaType] = useState<MediaType>("image");
  const [mediaError, setMediaError] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  const [linkItems, setLinkItems] = useState<LinkEntry[]>([]);
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState("");

  const [error, setError] = useState("");
  const [showValidation, setShowValidation] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdRecipeId, setCreatedRecipeId] = useState<string | null>(null);

  const ingredientRefs = useRef(new Map<number, HTMLInputElement>());
  const stepRefs = useRef(new Map<number, HTMLTextAreaElement>());
  const pendingFocus = useRef<{ kind: ListKind; id: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => { typesRequestRef.current += 1; };
  }, []);

  function loadRecipeTypes() {
    const request = ++typesRequestRef.current;
    setTypesLoading(true);
    setTypesError("");
    getRecipeTypes()
      .then((types) => {
        if (request !== typesRequestRef.current) return;
        setRecipeTypes((previous) => [
          ...types,
          ...previous.filter((type) =>
            selectedTypeIdsRef.current.includes(type.id) && !types.some((item) => item.id === type.id)),
        ]);
      })
      .catch((loadError) => {
        if (request !== typesRequestRef.current) return;
        setTypesError(loadError instanceof Error ? loadError.message : t("cannotLoadRecipeTypes"));
        showApiError(loadError, t("cannotLoadRecipeTypes"));
      })
      .finally(() => {
        if (request === typesRequestRef.current) setTypesLoading(false);
      });
  }

  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;

    pendingFocus.current = null;
    const element =
      target.kind === "ingredient" ? ingredientRefs.current.get(target.id) : stepRefs.current.get(target.id);

    if (element) {
      element.focus();
      const end = element.value.length;
      element.setSelectionRange(end, end);
    }
  }, [ingredientRows, stepRows]);

  const ingredients = useMemo(
    () => ingredientRows.map((row) => row.value.trim()).filter(Boolean),
    [ingredientRows],
  );
  const steps = useMemo(() => stepRows.map((row) => row.value.trim()).filter(Boolean), [stepRows]);
  const selectedTypeSet = useMemo(() => new Set(selectedTypeIds), [selectedTypeIds]);
  const selectedTypes = useMemo(
    () => recipeTypes.filter((type) => selectedTypeSet.has(type.id)),
    [recipeTypes, selectedTypeSet],
  );
  const coverImage = mediaItems.find((item) => item.type === "image");

  const hasTitle = title.trim().length > 0;
  const hasShortDescription = shortDescription.trim().length > 0;
  const basicsDone = hasTitle && hasShortDescription;

  const checklist: Array<{ key: string; section: SectionId; label: string; done: boolean; error: string }> = [
    { key: "title", section: "basics", label: t("recipeNameLabel"), done: hasTitle, error: t("completeRequiredFields") },
    {
      key: "shortDescription",
      section: "basics",
      label: t("shortDescriptionLabel"),
      done: hasShortDescription,
      error: t("completeRequiredFields"),
    },
    {
      key: "ingredients",
      section: "ingredients",
      label: t("addRecipeCheckIngredients"),
      done: ingredients.length > 0,
      error: t("addAtLeastOneIngredient"),
    },
    {
      key: "steps",
      section: "steps",
      label: t("addRecipeCheckSteps"),
      done: steps.length > 0,
      error: t("addAtLeastOneStep"),
    },
    {
      key: "types",
      section: "details",
      label: t("addRecipeCheckType"),
      done: selectedTypeIds.length > 0,
      error: t("pickAtLeastOneType"),
    },
  ];
  const completedCount = checklist.filter((item) => item.done).length;
  const isReady = completedCount === checklist.length;
  const displayedError = (showValidation ? checklist.find((item) => !item.done)?.error : undefined) ?? error;

  const requiredBadge = { label: t("requiredBadge"), required: true };
  const optionalBadge = { label: t("optionalBadge"), required: false };

  function scrollToSection(section: SectionId) {
    document.getElementById(`section-${section}`)?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }

  /* ── Ingredient & step rows ─────────────────────────────────────────── */

  function setRows(kind: ListKind) {
    return kind === "ingredient" ? setIngredientRows : setStepRows;
  }

  function getRows(kind: ListKind) {
    return kind === "ingredient" ? ingredientRows : stepRows;
  }

  function changeRow(kind: ListKind, id: number, value: string) {
    setRows(kind)((rows) => rows.map((row) => (row.id === id ? { ...row, value } : row)));
  }

  function insertRowsAfter(kind: ListKind, afterId: number | null, values: string[]) {
    if (values.length === 0) return;

    const newRows = values.map((value) => createRow(value));
    setRows(kind)((rows) => {
      const index = afterId === null ? rows.length - 1 : rows.findIndex((row) => row.id === afterId);
      const next = [...rows];
      next.splice(index + 1, 0, ...newRows);
      return next;
    });
    pendingFocus.current = { kind, id: newRows[newRows.length - 1].id };
  }

  function appendRow(kind: ListKind) {
    const rows = getRows(kind);
    const last = rows[rows.length - 1];

    if (last && !last.value.trim()) {
      const element = kind === "ingredient" ? ingredientRefs.current.get(last.id) : stepRefs.current.get(last.id);
      element?.focus();
      return;
    }

    insertRowsAfter(kind, null, [""]);
  }

  function removeRow(kind: ListKind, id: number, focusSibling = false) {
    const rows = getRows(kind);

    if (rows.length <= 1) {
      setRows(kind)((current) => current.map((row) => ({ ...row, value: "" })));
      return;
    }

    const index = rows.findIndex((row) => row.id === id);
    const sibling = rows[index - 1] ?? rows[index + 1];
    setRows(kind)((current) => current.filter((row) => row.id !== id));

    if (focusSibling && sibling) {
      pendingFocus.current = { kind, id: sibling.id };
    }
  }

  function moveStep(id: number, direction: -1 | 1) {
    setStepRows((rows) => {
      const index = rows.findIndex((row) => row.id === id);
      const target = index + direction;

      if (index < 0 || target < 0 || target >= rows.length) return rows;

      const next = [...rows];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function formatStep(id: number, style: "bold" | "italic") {
    const textarea = stepRefs.current.get(id);
    if (!textarea) return;

    const { selectionStart: start, selectionEnd: end, value } = textarea;
    if (start === end) return;

    const marker = style === "bold" ? "**" : "*";
    changeRow("step", id, `${value.slice(0, start)}${marker}${value.slice(start, end)}${marker}${value.slice(end)}`);

    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(start + marker.length, end + marker.length);
    });
  }

  function handleRowKeyDown(
    kind: ListKind,
    row: Row,
    event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) {
    if (event.nativeEvent.isComposing) return;

    if (kind === "step" && (event.ctrlKey || event.metaKey) && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === "b" || key === "i") {
        event.preventDefault();
        formatStep(row.id, key === "b" ? "bold" : "italic");
        return;
      }
    }

    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (row.value.trim()) {
        insertRowsAfter(kind, row.id, [""]);
      }
      return;
    }

    if (event.key === "Backspace" && row.value === "" && getRows(kind).length > 1) {
      event.preventDefault();
      removeRow(kind, row.id, true);
    }
  }

  function handleRowPaste(kind: ListKind, row: Row, event: ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    const text = event.clipboardData.getData("text");
    if (!/\r?\n/.test(text.trim())) return;

    const lines = splitPastedLines(text, kind === "ingredient" ? INGREDIENT_PREFIX : STEP_PREFIX);
    if (lines.length === 0) return;

    event.preventDefault();

    if (row.value.trim()) {
      insertRowsAfter(kind, row.id, lines);
      return;
    }

    const [first, ...rest] = lines;
    changeRow(kind, row.id, first);

    if (rest.length > 0) {
      insertRowsAfter(kind, row.id, rest);
    } else {
      pendingFocus.current = { kind, id: row.id };
    }
  }

  /* ── Recipe types ───────────────────────────────────────────────────── */

  function changeSelectedTypes(ids: string[]) {
    selectedTypeIdsRef.current = ids;
    setSelectedTypeIds(ids);
  }

  /* ── Media ──────────────────────────────────────────────────────────── */

  function readFile(file: File) {
    return new Promise<MediaEntry>((resolve, reject) => {
      const type = detectFileMediaType(file);

      if (!type) {
        reject(new Error(t("unsupportedFileFormat", { fileName: file.name })));
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== "string") {
          reject(new Error(t("cannotLoadFile", { fileName: file.name })));
          return;
        }

        resolve({ id: nextId(), type, url: reader.result });
      };
      reader.onerror = () => reject(new Error(t("errorReadingFile", { fileName: file.name })));
      reader.readAsDataURL(file);
    });
  }

  async function addFiles(fileList: FileList | null) {
    const files = Array.from(fileList ?? []);
    if (files.length === 0) return;

    try {
      const items = await Promise.all(files.map(readFile));
      setMediaItems((current) => [...current, ...items]);
      setMediaError("");
    } catch (uploadError) {
      setMediaError(uploadError instanceof Error ? uploadError.message : t("uploadFailed"));
    }
  }

  async function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    await addFiles(event.target.files);
    event.target.value = "";
  }

  function handleDragOver(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLButtonElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    setIsDragging(false);
    void addFiles(event.dataTransfer.files);
  }

  function handleMediaUrlChange(value: string) {
    setMediaUrl(value);
    const guess = guessMediaTypeFromUrl(value);
    if (guess) setMediaType(guess);
  }

  function addMediaFromUrl() {
    const url = mediaUrl.trim();

    if (!url) {
      setMediaError(t("enterMediaUrl"));
      return;
    }

    setMediaItems((current) => [...current, { id: nextId(), type: mediaType, url }]);
    setMediaUrl("");
    setMediaError("");
  }

  function removeMedia(id: number) {
    setMediaItems((current) => current.filter((item) => item.id !== id));
  }

  function makeCover(id: number) {
    setMediaItems((current) => {
      const item = current.find((entry) => entry.id === id);
      return item ? [item, ...current.filter((entry) => entry.id !== id)] : current;
    });
  }

  function describeMediaSource(url: string) {
    if (url.startsWith("data:")) return t("addRecipeUploadedFile");

    try {
      const parsed = new URL(url);
      return `${parsed.hostname}${parsed.pathname === "/" ? "" : parsed.pathname}`;
    } catch {
      return url;
    }
  }

  /* ── Links ──────────────────────────────────────────────────────────── */

  function addLink() {
    const label = linkLabel.trim();
    const url = linkUrl.trim();

    if (!label || !url) {
      setLinkError(t("enterLinkDetails"));
      return;
    }

    setLinkItems((current) => [...current, { id: nextId(), label, url }]);
    setLinkLabel("");
    setLinkUrl("");
    setLinkError("");
  }

  function submitOnEnter(action: () => void) {
    return (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter" && !event.nativeEvent.isComposing) {
        event.preventDefault();
        action();
      }
    };
  }

  /* ── Submit ─────────────────────────────────────────────────────────── */

  function resetForm() {
    setTitle("");
    setShortDescription("");
    setDescription("");
    setPreparationTime("");
    setServings("");
    setIngredientRows([createRow()]);
    setStepRows([createRow()]);
    setSelectedTypeIds([]);
    selectedTypeIdsRef.current = [];
    setMediaItems([]);
    setMediaUrl("");
    setMediaError("");
    setLinkItems([]);
    setLinkLabel("");
    setLinkUrl("");
    setLinkError("");
    setShowValidation(false);
    setError("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!token) {
      setError(t("mustBeLogged"));
      return;
    }

    const firstMissing = checklist.find((item) => !item.done);

    if (firstMissing) {
      setShowValidation(true);
      scrollToSection(firstMissing.section);
      return;
    }

    setIsSubmitting(true);

    try {
      const created = await createRecipe(
        {
          title: title.trim(),
          shortDescription: shortDescription.trim(),
          ...(description.trim() ? { description: description.trim() } : {}),
          ingredients,
          steps,
          ...(preparationTime.trim() ? { preparationTime: preparationTime.trim() } : {}),
          ...(servings.trim() ? { servings: servings.trim() } : {}),
          typeIds: selectedTypeIds,
          media: mediaItems.map(({ type, url }) => ({ type, url })),
          links: linkItems.map(({ label, url }) => ({ label, url })),
        },
        token,
      );

      resetForm();
      if (created.ingredientProcessingFailed) {
        showApiError(new Error(t("ingredientProcessingFailed")));
      } else {
        showSuccess(t("recipeSaved"));
      }
      setCreatedRecipeId(created?.id ?? "");
    } catch (createError) {
      showApiError(createError, t("recipeNotSaved"));
    } finally {
      setIsSubmitting(false);
    }
  }

  if (authLoading) {
    return (
      <main className={styles.page}>
        <PageSpinner fullPage />
      </main>
    );
  }

  if (!isLoggedIn) {
    return (
      <main className={styles.page}>
        <section className={styles.loginCard}>
          <h1>{t("needLoginToAdd")}</h1>
          <p>{t("loginAndAdd")}</p>
          <div className={styles.loginActions}>
            <Link href="/login">{t("login")}</Link>
          </div>
        </section>
      </main>
    );
  }

  const invalid = (section: SectionId) =>
    showValidation && checklist.some((item) => item.section === section && !item.done);

  return (
    <>
      {createdRecipeId !== null ? (
        <SuccessDialog
          title={t("recipeSaved")}
          description={t("recipeAddedSuccess")}
          actionLabel={t("viewRecipe")}
          onAction={() => router.push(createdRecipeId ? `/recipes/${createdRecipeId}` : "/recipes")}
        />
      ) : null}

      <main className={styles.page}>
        <header className={styles.header}>
          <span className={styles.headerIcon} aria-hidden="true">
            <Icon name="chefHat" size={30} strokeWidth={1.9} />
          </span>
          <div className={styles.headerText}>
            <span className={styles.eyebrow}>
              <Icon name="sparkles" size={14} />
              {t("addRecipeEyebrow")}
            </span>
            <h1 className={styles.title}>{t("addRecipeTitle")}</h1>
            <p className={styles.subtitle}>{t("addRecipeSubtitle")}</p>
          </div>
        </header>

        <form className={styles.layout} onSubmit={handleSubmit} noValidate>
          <div className={styles.main}>
            {/* 1 ── Basics */}
            <FormSection
              id="basics"
              step={1}
              icon="edit"
              title={t("addRecipeBasicsStepTitle")}
              hint={t("addRecipeBasicsStepHint")}
              badge={requiredBadge}
              complete={basicsDone}
              invalid={invalid("basics")}
            >
              <div className={styles.field}>
                <label className={styles.label} htmlFor="title">
                  {t("recipeNameLabel")}
                </label>
                <input
                  className={`${styles.input} ${styles.inputLarge}`}
                  id="title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder={t("recipeTitlePlaceholder")}
                  autoComplete="off"
                  aria-invalid={showValidation && !hasTitle}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label} htmlFor="shortDescription">
                  {t("shortDescriptionLabel")}
                </label>
                <input
                  className={styles.input}
                  id="shortDescription"
                  value={shortDescription}
                  onChange={(event) => setShortDescription(event.target.value)}
                  placeholder={t("recipeShortDescriptionPlaceholder")}
                  autoComplete="off"
                  aria-invalid={showValidation && !hasShortDescription}
                />
              </div>

              <div className={styles.field}>
                <div className={styles.labelRow}>
                  <label className={styles.label} htmlFor="description">
                    {t("detailedDescriptionLabel")}
                  </label>
                  <span className={styles.optionalText}>{t("optionalBadge")}</span>
                </div>
                <textarea
                  className={styles.textarea}
                  id="description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder={t("recipeDescriptionPlaceholder")}
                  rows={4}
                />
              </div>
            </FormSection>

            {/* 2 ── Ingredients */}
            <FormSection
              id="ingredients"
              step={2}
              icon="list"
              title={t("ingredients")}
              hint={t("addRecipeIngredientsStepHint")}
              badge={requiredBadge}
              complete={ingredients.length > 0}
              invalid={invalid("ingredients")}
            >
              <ul className={styles.rowList}>
                {ingredientRows.map((row, index) => (
                  <li key={row.id} className={styles.ingredientRow}>
                    <span
                      className={`${styles.ingredientBullet} ${row.value.trim() ? "" : styles.ingredientBulletEmpty}`}
                      aria-hidden="true"
                    />
                    <IngredientAutocomplete
                      inputRef={(element) => {
                        if (element) ingredientRefs.current.set(row.id, element);
                        else ingredientRefs.current.delete(row.id);
                      }}
                      className={styles.rowInput}
                      value={row.value}
                      onChange={(value) => changeRow("ingredient", row.id, value)}
                      onKeyDown={(event) => handleRowKeyDown("ingredient", row, event)}
                      onPaste={(event) => handleRowPaste("ingredient", row, event)}
                      placeholder={index === 0 ? t("addRecipeIngredientPlaceholder") : ""}
                      label={t("addRecipeIngredientLabel", { number: index + 1 })}
                    />
                    <button
                      type="button"
                      className={`${styles.iconButton} ${styles.iconButtonDanger}`}
                      onClick={() => removeRow("ingredient", row.id)}
                      disabled={ingredientRows.length === 1 && !row.value}
                      aria-label={t("addRecipeRemoveItem")}
                      title={t("addRecipeRemoveItem")}
                    >
                      <Icon name="close" size={16} />
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className={styles.addRowButton} onClick={() => appendRow("ingredient")}>
                <Icon name="plus" size={16} strokeWidth={2.2} />
                {t("addRecipeAddIngredient")}
              </button>
            </FormSection>

            {/* 3 ── Steps */}
            <FormSection
              id="steps"
              step={3}
              icon="chefHat"
              title={t("addRecipeStepsStepTitle")}
              hint={t("addRecipeStepsStepHint")}
              badge={requiredBadge}
              complete={steps.length > 0}
              invalid={invalid("steps")}
            >
              <ol className={styles.stepList}>
                {stepRows.map((row, index) => (
                  <li key={row.id} className={styles.stepRow}>
                    <span
                      className={`${styles.stepNumber} ${row.value.trim() ? styles.stepNumberFilled : ""}`}
                      aria-hidden="true"
                    >
                      {index + 1}
                    </span>
                    <div className={styles.stepCard}>
                      <textarea
                        ref={(element) => {
                          if (element) {
                            stepRefs.current.set(row.id, element);
                            autoResize(element);
                          } else {
                            stepRefs.current.delete(row.id);
                          }
                        }}
                        className={styles.stepInput}
                        value={row.value}
                        rows={1}
                        onChange={(event) => changeRow("step", row.id, event.target.value)}
                        onKeyDown={(event) => handleRowKeyDown("step", row, event)}
                        onPaste={(event) => handleRowPaste("step", row, event)}
                        placeholder={t("addRecipeStepPlaceholder", { number: index + 1 })}
                        aria-label={t("addRecipeStepLabel", { number: index + 1 })}
                      />
                      <div className={styles.stepToolbar}>
                        <div className={styles.toolGroup}>
                          <button
                            type="button"
                            className={styles.toolButton}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => formatStep(row.id, "bold")}
                            aria-label={t("bold")}
                            title={`${t("bold")} (Ctrl+B)`}
                          >
                            <strong>B</strong>
                          </button>
                          <button
                            type="button"
                            className={styles.toolButton}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => formatStep(row.id, "italic")}
                            aria-label={t("italic")}
                            title={`${t("italic")} (Ctrl+I)`}
                          >
                            <em>I</em>
                          </button>
                        </div>
                        <div className={styles.toolGroup}>
                          <button
                            type="button"
                            className={styles.iconButton}
                            onClick={() => moveStep(row.id, -1)}
                            disabled={index === 0}
                            aria-label={t("addRecipeMoveUp")}
                            title={t("addRecipeMoveUp")}
                          >
                            <Icon name="arrowUp" size={16} />
                          </button>
                          <button
                            type="button"
                            className={styles.iconButton}
                            onClick={() => moveStep(row.id, 1)}
                            disabled={index === stepRows.length - 1}
                            aria-label={t("addRecipeMoveDown")}
                            title={t("addRecipeMoveDown")}
                          >
                            <Icon name="arrowDown" size={16} />
                          </button>
                          <button
                            type="button"
                            className={`${styles.iconButton} ${styles.iconButtonDanger}`}
                            onClick={() => removeRow("step", row.id)}
                            disabled={stepRows.length === 1 && !row.value}
                            aria-label={t("addRecipeRemoveItem")}
                            title={t("addRecipeRemoveItem")}
                          >
                            <Icon name="trash" size={16} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
              <button type="button" className={styles.addRowButton} onClick={() => appendRow("step")}>
                <Icon name="plus" size={16} strokeWidth={2.2} />
                {t("addRecipeAddStep")}
              </button>
            </FormSection>

            {/* 4 ── Category & details */}
            <FormSection
              id="details"
              step={4}
              icon="tag"
              title={t("addRecipeDetailsStepTitle")}
              hint={t("recipeTypeSectionDescription")}
              badge={requiredBadge}
              complete={selectedTypeIds.length > 0}
              invalid={invalid("details")}
            >
              <div className={styles.field}>
                <div className={styles.labelRow}>
                  <label className={styles.label} htmlFor="typeIds">
                    {t("recipeTypesLabel")}
                  </label>
                  {selectedTypeIds.length > 0 ? (
                    <span className={styles.counter}>
                      {t("recipeTypePickerSelectedCount", { count: selectedTypeIds.length })}
                    </span>
                  ) : null}
                </div>

                <RecipeTypeMultiSelect
                  id="typeIds"
                  options={recipeTypes}
                  selectedIds={selectedTypeIds}
                  onChangeAction={changeSelectedTypes}
                  onOpen={loadRecipeTypes}
                  placeholder={t("recipeTypePickerPlaceholder")}
                  selectedCountLabelAction={(count) => t("recipeTypePickerSelectedCount", { count })}
                  selectAllLabel={t("selectAllTypes")}
                  clearLabel={t("clearTypes")}
                  emptyLabel={typesLoading ? t("loadingRecipeTypes") : t("noRecipeTypesAvailable")}
                />
                {typesLoading && recipeTypes.length > 0 ? <p role="status">{t("loadingRecipeTypes")}</p> : null}
                {typesError ? <p className={styles.error} role="alert">{typesError}</p> : null}
              </div>

              <div className={styles.fieldGrid}>
                <div className={styles.field}>
                  <div className={styles.labelRow}>
                    <label className={styles.label} htmlFor="preparationTime">
                      {t("preparationTimeLabel")}
                    </label>
                    <span className={styles.optionalText}>{t("optionalBadge")}</span>
                  </div>
                  <div className={styles.inputWithIcon}>
                    <Icon name="clock" size={18} />
                    <input
                      className={styles.input}
                      id="preparationTime"
                      value={preparationTime}
                      onChange={(event) => setPreparationTime(event.target.value)}
                      placeholder={t("preparationTimePlaceholder")}
                      autoComplete="off"
                    />
                  </div>
                </div>

                <div className={styles.field}>
                  <div className={styles.labelRow}>
                    <label className={styles.label} htmlFor="servings">
                      {t("servingsLabel")}
                    </label>
                    <span className={styles.optionalText}>{t("optionalBadge")}</span>
                  </div>
                  <div className={styles.inputWithIcon}>
                    <Icon name="users" size={18} />
                    <input
                      className={styles.input}
                      id="servings"
                      value={servings}
                      onChange={(event) => setServings(event.target.value)}
                      placeholder={t("servingsPlaceholder")}
                      autoComplete="off"
                    />
                  </div>
                </div>
              </div>
            </FormSection>

            {/* 5 ── Media */}
            <FormSection
              id="media"
              step={5}
              icon="image"
              title={t("addRecipeMediaStepTitle")}
              hint={t("addRecipeMediaStepHint")}
              badge={optionalBadge}
              complete={mediaItems.length > 0}
            >
              <input
                ref={fileInputRef}
                id="mediaFiles"
                className={styles.hiddenInput}
                type="file"
                accept="image/*,video/*,application/pdf"
                multiple
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => void handleFileInput(event)}
              />
              <button
                type="button"
                className={`${styles.dropzone} ${isDragging ? styles.dropzoneActive : ""}`}
                onClick={() => fileInputRef.current?.click()}
                onDragEnter={handleDragOver}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
              >
                <span className={styles.dropzoneIcon} aria-hidden="true">
                  <Icon name="upload" size={24} />
                </span>
                <span className={styles.dropzoneTitle}>{t("addRecipeDropzoneTitle")}</span>
                <span className={styles.dropzoneHint}>{t("addRecipeDropzoneHint")}</span>
              </button>

              <div className={styles.urlRow}>
                <div className={styles.segmented} role="radiogroup" aria-label={t("mediaTypeLabel")}>
                  {MEDIA_TYPES.map((type) => (
                    <button
                      key={type}
                      type="button"
                      role="radio"
                      aria-checked={mediaType === type}
                      className={`${styles.segment} ${mediaType === type ? styles.segmentActive : ""}`}
                      onClick={() => setMediaType(type)}
                    >
                      <Icon name={MEDIA_ICONS[type]} size={16} />
                      {t(type)}
                    </button>
                  ))}
                </div>
                <div className={styles.inlineAdd}>
                  <input
                    className={styles.input}
                    value={mediaUrl}
                    onChange={(event) => handleMediaUrlChange(event.target.value)}
                    onKeyDown={submitOnEnter(addMediaFromUrl)}
                    placeholder={t("addRecipeMediaUrlPlaceholder")}
                    aria-label={t("mediaUrlLabel")}
                    inputMode="url"
                    autoComplete="off"
                  />
                  <button type="button" className={styles.inlineAddButton} onClick={addMediaFromUrl}>
                    <Icon name="plus" size={16} strokeWidth={2.2} />
                    {t("addRecipeAddButton")}
                  </button>
                </div>
              </div>

              {mediaError ? (
                <p className={styles.inlineError} role="alert">
                  <Icon name="alertCircle" size={16} />
                  {mediaError}
                </p>
              ) : null}

              {mediaItems.length > 0 ? (
                <ul className={styles.mediaGrid}>
                  {mediaItems.map((item) => {
                    const isCover = item.id === coverImage?.id;
                    return (
                      <li key={item.id} className={styles.mediaTile}>
                        {item.type === "image" ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={item.url} alt="" className={styles.mediaThumb} />
                        ) : (
                          <div className={styles.mediaPlaceholder}>
                            <Icon name={MEDIA_ICONS[item.type]} size={28} />
                            <span>{t(item.type)}</span>
                            <small>{describeMediaSource(item.url)}</small>
                          </div>
                        )}
                        {isCover ? <span className={styles.coverBadge}>{t("addRecipeCoverBadge")}</span> : null}
                        <div className={styles.mediaTileActions}>
                          {item.type === "image" && !isCover ? (
                            <button
                              type="button"
                              className={styles.tileButton}
                              onClick={() => makeCover(item.id)}
                              aria-label={t("addRecipeSetCover")}
                              title={t("addRecipeSetCover")}
                            >
                              <Icon name="sparkles" size={14} />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className={`${styles.tileButton} ${styles.tileButtonDanger}`}
                            onClick={() => removeMedia(item.id)}
                            aria-label={t("addRecipeRemoveItem")}
                            title={t("addRecipeRemoveItem")}
                          >
                            <Icon name="close" size={14} strokeWidth={2.2} />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </FormSection>

            {/* 6 ── Links */}
            <FormSection
              id="links"
              step={6}
              icon="link"
              title={t("addRecipeLinksStepTitle")}
              hint={t("linksHint")}
              badge={optionalBadge}
              complete={linkItems.length > 0}
            >
              <div className={styles.linkForm}>
                <input
                  className={styles.input}
                  value={linkLabel}
                  onChange={(event) => setLinkLabel(event.target.value)}
                  onKeyDown={submitOnEnter(addLink)}
                  placeholder={t("linkLabelPlaceholder")}
                  aria-label={t("linkLabelField")}
                  autoComplete="off"
                />
                <input
                  className={styles.input}
                  value={linkUrl}
                  onChange={(event) => setLinkUrl(event.target.value)}
                  onKeyDown={submitOnEnter(addLink)}
                  placeholder="https://..."
                  aria-label={t("linkUrlField")}
                  inputMode="url"
                  autoComplete="off"
                />
                <button type="button" className={styles.inlineAddButton} onClick={addLink}>
                  <Icon name="plus" size={16} strokeWidth={2.2} />
                  {t("addRecipeAddButton")}
                </button>
              </div>

              {linkError ? (
                <p className={styles.inlineError} role="alert">
                  <Icon name="alertCircle" size={16} />
                  {linkError}
                </p>
              ) : null}

              {linkItems.length > 0 ? (
                <ul className={styles.linkList}>
                  {linkItems.map((item) => (
                    <li key={item.id} className={styles.linkItem}>
                      <span className={styles.linkIcon} aria-hidden="true">
                        <Icon name="link" size={16} />
                      </span>
                      <span className={styles.linkText}>
                        <strong>{item.label}</strong>
                        <span>{item.url}</span>
                      </span>
                      <button
                        type="button"
                        className={`${styles.iconButton} ${styles.iconButtonDanger}`}
                        onClick={() => setLinkItems((current) => current.filter((entry) => entry.id !== item.id))}
                        aria-label={t("addRecipeRemoveItem")}
                        title={t("addRecipeRemoveItem")}
                      >
                        <Icon name="close" size={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </FormSection>
          </div>

          <aside className={styles.rail}>
            <div className={styles.previewCard}>
              <div className={styles.previewCover}>
                {coverImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={coverImage.url} alt="" />
                ) : (
                  <span className={styles.previewCoverEmpty} aria-hidden="true">
                    <Icon name="image" size={34} strokeWidth={1.5} />
                  </span>
                )}
                <span className={styles.previewLabel}>
                  <span className={styles.liveDot} aria-hidden="true" />
                  {t("addRecipePreviewLabel")}
                </span>
              </div>
              <div className={styles.previewBody}>
                {selectedTypes.length > 0 ? <RecipeTypeBadges types={selectedTypes} maxVisible={3} /> : null}
                <p className={`${styles.previewTitle} ${hasTitle ? "" : styles.previewPlaceholder}`}>
                  {hasTitle ? title.trim() : t("addRecipePreviewNamePlaceholder")}
                </p>
                <p className={`${styles.previewText} ${hasShortDescription ? "" : styles.previewPlaceholder}`}>
                  {hasShortDescription ? shortDescription.trim() : t("addRecipePreviewDescriptionPlaceholder")}
                </p>
                <div className={styles.previewMeta}>
                  {preparationTime.trim() ? (
                    <span>
                      <Icon name="clock" size={14} />
                      {preparationTime.trim()}
                    </span>
                  ) : null}
                  {servings.trim() ? (
                    <span>
                      <Icon name="users" size={14} />
                      {servings.trim()}
                    </span>
                  ) : null}
                  <span>
                    <Icon name="list" size={14} />
                    {t("addRecipeIngredientsCount", { count: ingredients.length })}
                  </span>
                  <span>
                    <Icon name="chefHat" size={14} />
                    {t("addRecipeStepsCount", { count: steps.length })}
                  </span>
                </div>
              </div>
            </div>

            <div className={styles.publishCard}>
              <div className={styles.publishHeader}>
                <h2 className={styles.publishTitle}>{t("addRecipeChecklistTitle")}</h2>
                <span className={styles.publishCount}>
                  {completedCount}/{checklist.length}
                </span>
              </div>
              <div
                className={styles.progressTrack}
                role="progressbar"
                aria-label={t("addRecipeChecklistProgress", { done: completedCount, total: checklist.length })}
                aria-valuemin={0}
                aria-valuemax={checklist.length}
                aria-valuenow={completedCount}
              >
                <span
                  className={styles.progressFill}
                  style={{ width: `${(completedCount / checklist.length) * 100}%` }}
                />
              </div>

              <ul className={styles.checklist}>
                {checklist.map((item) => (
                  <li key={item.key}>
                    <button
                      type="button"
                      className={`${styles.checkItem} ${item.done ? styles.checkItemDone : ""} ${
                        showValidation && !item.done ? styles.checkItemMissing : ""
                      }`}
                      onClick={() => scrollToSection(item.section)}
                    >
                      <span className={styles.checkIcon} aria-hidden="true">
                        {item.done ? <Icon name="check" size={12} strokeWidth={3} /> : null}
                      </span>
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>

              {displayedError ? (
                <p className={styles.formError} role="alert">
                  <Icon name="alertCircle" size={16} />
                  {displayedError}
                </p>
              ) : null}

              <button type="submit" className={styles.submitButton} disabled={isSubmitting}>
                <Icon name="send" size={18} />
                {isSubmitting ? t("savingRecipe") : t("saveRecipeButton")}
              </button>
              <p className={styles.publishHint}>
                {isReady ? t("addRecipeReadyHint") : t("addRecipeChecklistDescription")}
              </p>
            </div>
          </aside>
          {isSubmitting ? <PageSpinner overlay label={t("savingRecipe")} /> : null}
        </form>
      </main>
    </>
  );
}
