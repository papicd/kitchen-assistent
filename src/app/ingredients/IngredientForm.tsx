"use client";

import { ClipboardEvent, FormEvent, KeyboardEvent, useId, useRef, useState } from "react";
import { Dropdown } from "../../components/Dropdown";
import { Icon } from "../../components/Icon";
import { IngredientDetails, IngredientInput, IngredientType } from "../../lib/types";
import { useTranslation } from "../../lib/useTranslation";
import pageStyles from "../page.module.scss";
import styles from "./page.module.scss";

const NAME_MAX_LENGTH = 120;

type Row = { id: number; value: string; focus: boolean };

type Props = {
  title: string;
  ingredient?: IngredientDetails;
  types: IngredientType[];
  onSave: (input: IngredientInput) => Promise<unknown>;
  onCancel: () => void;
};

let lastRowId = 0;

function createRow(value = "", focus = false): Row {
  lastRowId += 1;
  return { id: lastRowId, value, focus };
}

function splitPastedNames(text: string) {
  // A comma followed by a digit belongs to the name, as in "mleko 2,8%".
  return text
    .split(/[\r\n\t;]+|,(?!\d)/)
    .map((name) => name.trim().replace(/^[-*•·]\s+/, ""))
    .filter(Boolean);
}

function focusInput(item?: Element | null) {
  item?.querySelector("input")?.focus();
}

export function IngredientForm({ title, ingredient, types, onSave, onCancel }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const [name, setName] = useState(ingredient?.name ?? "");
  const [variant, setVariant] = useState(ingredient?.variant ?? "");
  const [typeId, setTypeId] = useState(ingredient?.typeId ?? "");
  const [rows, setRows] = useState<Row[]>(() =>
    ingredient?.otherNames.length ? ingredient.otherNames.map((value) => createRow(value)) : [createRow()],
  );
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    setSaving(true);
    await onSave({
      name: name.trim(),
      variant: variant.trim() || null,
      typeId: typeId || null,
      otherNames: rows.map((row) => row.value.trim()).filter(Boolean),
    });
    setSaving(false);
  }

  function changeRow(rowId: number, value: string) {
    setRows((current) => current.map((row) => (row.id === rowId ? { ...row, value } : row)));
  }

  function addNames(target: Row, values: string[]) {
    const added = values.map((value, index) => createRow(value, index === values.length - 1));
    setRows((current) => current.flatMap((row) => {
      if (row.id !== target.id) return [row];
      return row.value.trim() ? [row, ...added] : added;
    }));
  }

  function removeRow(rowId: number) {
    const blank = createRow();
    setRows((current) => {
      const remaining = current.filter((row) => row.id !== rowId);
      return remaining.length ? remaining : [blank];
    });
  }

  function addBlankRow() {
    const last = rows[rows.length - 1];
    if (last.value.trim()) addNames(last, [""]);
    else focusInput(listRef.current?.lastElementChild);
  }

  function handleRowKeyDown(event: KeyboardEvent<HTMLInputElement>, row: Row, index: number) {
    if (event.nativeEvent.isComposing) return;
    const item = event.currentTarget.closest("li");

    // Enter in a blank field saves the ingredient.
    if (event.key === "Enter" && row.value.trim()) {
      event.preventDefault();
      const next = rows[index + 1];
      if (next && !next.value.trim()) focusInput(item?.nextElementSibling);
      else addNames(row, [""]);
    } else if (event.key === "Backspace" && !row.value && rows.length > 1) {
      event.preventDefault();
      focusInput(item?.previousElementSibling ?? item?.nextElementSibling);
      removeRow(row.id);
    }
  }

  function handleRowPaste(event: ClipboardEvent<HTMLInputElement>, row: Row) {
    const names = splitPastedNames(event.clipboardData.getData("text"));
    if (names.length < 2) return;
    event.preventDefault();
    addNames(row, names);
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>

      <div className={styles.fields}>
        <div className={pageStyles.field}>
          <label htmlFor={`${id}-name`}>{t("ingredientNameLabel")}</label>
          <input
            autoFocus
            id={`${id}-name`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t("ingredientNamePlaceholder")}
            maxLength={NAME_MAX_LENGTH}
            autoComplete="off"
            required
          />
        </div>

        <div className={pageStyles.field}>
          <label htmlFor={`${id}-variant`}>
            {t("ingredientReviewVariant")} <span className={styles.optional}>({t("optionalBadge").toLowerCase()})</span>
          </label>
          <input
            id={`${id}-variant`}
            value={variant}
            onChange={(event) => setVariant(event.target.value)}
            placeholder={t("ingredientVariantPlaceholder")}
            maxLength={NAME_MAX_LENGTH}
            autoComplete="off"
            aria-describedby={`${id}-variant-hint`}
          />
          <p id={`${id}-variant-hint`} className={styles.hint}>{t("ingredientVariantHint")}</p>
        </div>

        <div className={pageStyles.field}>
          <span className={styles.label}>{t("ingredientReviewType")}</span>
          <Dropdown
            label={t("ingredientReviewType")}
            placeholder={t("ingredientReviewNoType")}
            value={typeId}
            options={[
              { value: "", label: t("ingredientReviewNoType") },
              ...types.map((type) => ({ value: type.id, label: type.name })),
            ]}
            onChange={setTypeId}
          />
        </div>
      </div>

      <fieldset className={styles.otherNamesField}>
        <legend className={styles.label}>
          {t("ingredientOtherNames")} <span className={styles.optional}>({t("optionalBadge").toLowerCase()})</span>
        </legend>
        <p className={styles.hint}>{t("ingredientOtherNamesHint")}</p>
        <ul ref={listRef} className={styles.rows}>
          {rows.map((row, index) => (
            <li key={row.id} className={styles.row}>
              <input
                autoFocus={row.focus}
                aria-label={t("ingredientOtherNameLabel", { number: index + 1 })}
                value={row.value}
                onChange={(event) => changeRow(row.id, event.target.value)}
                onKeyDown={(event) => handleRowKeyDown(event, row, index)}
                onPaste={(event) => handleRowPaste(event, row)}
                maxLength={NAME_MAX_LENGTH}
                autoComplete="off"
              />
              <button
                type="button"
                onClick={() => removeRow(row.id)}
                disabled={rows.length === 1 && !row.value}
                aria-label={t("pantryRemove", { name: row.value || t("ingredientOtherNameLabel", { number: index + 1 }) })}
              >
                <Icon name="close" size={16} />
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className={styles.addRow} onClick={addBlankRow}>
          <Icon name="plus" size={16} strokeWidth={2.2} />
          {t("addIngredientOtherName")}
        </button>
      </fieldset>

      <div className={styles.formActions}>
        <button type="submit" className={styles.primary} disabled={saving}>
          {saving ? t("saving") : t("save")}
        </button>
        <button type="button" className={styles.secondary} onClick={onCancel} disabled={saving}>
          {ingredient ? t("cancel") : t("close")}
        </button>
      </div>
    </form>
  );
}
