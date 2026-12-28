"use client";

import { ClipboardEvent, KeyboardEvent, Ref, useEffect, useId, useRef, useState } from "react";
import { searchIngredients } from "../lib/api";
import { ingredientFragment } from "../lib/ingredient-autocomplete";
import { Ingredient } from "../lib/types";
import { useTranslation } from "../lib/useTranslation";
import styles from "./IngredientAutocomplete.module.scss";

type Props = {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  className?: string;
  inputRef?: Ref<HTMLInputElement>;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  onPaste?: (event: ClipboardEvent<HTMLInputElement>) => void;
};

export function IngredientAutocomplete({ value, onChange, label, placeholder, className, inputRef, onKeyDown, onPaste }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Ingredient[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [active, setActive] = useState(-1);
  const [retry, setRetry] = useState(0);
  const [caret, setCaret] = useState<number | null>(null);
  const requestId = useRef(0);
  const id = useId();
  const fragment = ingredientFragment(value);
  const query = fragment?.query ?? "";
  const visible = open && !!fragment && (caret === null || caret >= fragment.end);

  useEffect(() => {
    if (!visible) return;
    const requestRef = requestId;
    const request = ++requestRef.current;
    const timer = window.setTimeout(() => {
      searchIngredients(query).then((result) => {
        if (request !== requestId.current) return;
        setItems(result);
        setStatus("ready");
      }).catch(() => {
        if (request !== requestId.current) return;
        setStatus("error");
      });
    }, 250);
    return () => { window.clearTimeout(timer); requestRef.current++; };
  }, [visible, query, retry]);

  useEffect(() => {
    if (visible && active >= 0) document.getElementById(`${id}-option-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [active, id, visible]);

  function reset() {
    requestId.current++;
    setItems([]);
    setStatus("loading");
    setActive(-1);
    setRetry((previous) => previous + 1);
  }

  function choose(index: number) {
    const item = items[index];
    const current = ingredientFragment(value);
    if (!item || !current) return;
    onChange(value.slice(0, current.start) + item.name + value.slice(current.end));
    reset();
    setOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" && !open && fragment) {
      event.preventDefault();
      reset();
      setOpen(true);
      return;
    }
    if (event.key === "Escape" && visible) {
      event.preventDefault();
      reset();
      setOpen(false);
      return;
    }
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && visible && items.length) {
      event.preventDefault();
      setActive((previous) => event.key === "ArrowDown" ? (previous + 1) % items.length : (previous <= 0 ? items.length - 1 : previous - 1));
      return;
    }
    if (event.key === "Enter" && visible && active >= 0) {
      event.preventDefault();
      choose(active);
      return;
    }
    onKeyDown?.(event);
  }

  return (
    <div className={styles.root} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) { reset(); setOpen(false); }
    }}>
      <input ref={inputRef} className={`${styles.input} ${className ?? ""}`} value={value}
        aria-label={label} placeholder={placeholder} autoComplete="off" role="combobox"
        aria-autocomplete="list" aria-expanded={visible} aria-controls={visible ? `${id}-list` : undefined}
        aria-activedescendant={visible && active >= 0 ? `${id}-option-${active}` : undefined}
        onFocus={(event) => { reset(); setCaret(event.currentTarget.selectionStart); setOpen(true); }}
        onSelect={(event) => {
          const position = event.currentTarget.selectionStart;
          if (position !== caret) {
            reset();
            setCaret(position);
          }
        }}
        onChange={(event) => { reset(); setCaret(event.currentTarget.selectionStart); setOpen(true); onChange(event.target.value); }}
        onKeyDown={handleKeyDown} onPaste={(event) => {
          onPaste?.(event);
          if (event.defaultPrevented) { reset(); setOpen(true); }
        }} />
      {visible ? <div className={styles.panel}>
        <ul className={styles.list} id={`${id}-list`} role="listbox" aria-label={label}>
          {items.map((item, index) => <li key={item.id} id={`${id}-option-${index}`} role="option"
            aria-selected={active === index} className={`${styles.option} ${active === index ? styles.active : ""}`}
            onMouseMove={() => setActive(index)} onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(index)}>{item.name}</li>)}
        </ul>
        {status === "loading" ? <p className={styles.status} role="status">{t("pantrySuggestionsLoading")}</p> : null}
        {status === "ready" && !items.length ? <p className={styles.status}>{t("pantrySuggestionsEmpty")}</p> : null}
        {status === "error" ? <div className={styles.status} role="alert">{t("pantrySuggestionsError")}{" "}
          <button type="button" onClick={reset}>{t("retry")}</button>
        </div> : null}
      </div> : null}
    </div>
  );
}
