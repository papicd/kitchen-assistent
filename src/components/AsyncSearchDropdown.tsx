"use client";

import { KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { Icon } from "./Icon";
import styles from "./AsyncSearchDropdown.module.scss";

export type SearchDropdownOption = { value: string; label: string; description?: string };
export type SearchDropdownResult = { items: SearchDropdownOption[]; hasMore: boolean };

type Props = {
  label: string;
  searchLabel: string;
  searchPlaceholder: string;
  loadingLabel: string;
  emptyLabel: string;
  errorLabel: string;
  retryLabel: string;
  loadMoreLabel: string;
  loadOptions: (query: string, page: number) => Promise<SearchDropdownResult>;
  onSelect: (value: string) => void;
};

export function AsyncSearchDropdown({
  label, searchLabel, searchPlaceholder, loadingLabel, emptyLabel, errorLabel,
  retryLabel, loadMoreLabel, loadOptions, onSelect,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<SearchDropdownOption[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [active, setActive] = useState(-1);
  const [retry, setRetry] = useState(0);
  const requestId = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const requestRef = requestId;
    const request = ++requestRef.current;
    const timer = window.setTimeout(() => {
      loadOptions(query.trim(), 1).then((result) => {
        if (request !== requestId.current) return;
        setItems(result.items);
        setHasMore(result.hasMore);
        setPage(1);
        setStatus("ready");
      }).catch(() => {
        if (request === requestId.current) setStatus("error");
      });
    }, query.trim() ? 250 : 0);
    return () => { window.clearTimeout(timer); requestRef.current++; };
  }, [open, query, retry, loadOptions]);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: Event) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [open]);

  useEffect(() => {
    if (open && active >= 0) document.getElementById(`${id}-option-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [active, id, open]);

  async function loadMore() {
    const request = ++requestId.current;
    setStatus("loading");
    try {
      const result = await loadOptions(query.trim(), page + 1);
      if (request !== requestId.current) return;
      setItems((previous) => [...previous, ...result.items.filter((item) => !previous.some((existing) => existing.value === item.value))]);
      setHasMore(result.hasMore);
      setPage((previous) => previous + 1);
      setStatus("ready");
    } catch {
      if (request === requestId.current) setStatus("error");
    }
  }

  function choose(index: number) {
    const item = items[index];
    if (!item) return;
    setOpen(false);
    onSelect(item.value);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!items.length) return;
      setActive((previous) => event.key === "ArrowDown"
        ? (previous + 1) % items.length
        : (previous <= 0 ? items.length - 1 : previous - 1));
    } else if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      choose(active);
    }
  }

  return (
    <div ref={rootRef} className={styles.root} onKeyDown={(event) => {
      if (event.key === "Escape" && open) {
        event.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
      }
    }}>
      <button ref={buttonRef} type="button" className={styles.trigger} aria-expanded={open}
        aria-haspopup="dialog" onClick={() => {
          if (!open) {
            setQuery("");
            setItems([]);
            setHasMore(false);
            setActive(-1);
            setStatus("loading");
          }
          setOpen(!open);
        }}>
        <Icon name="plus" size={17} /> {label}
      </button>
      {open ? (
        <div className={styles.panel} role="dialog" aria-label={label}>
          <div className={styles.search}>
            <Icon name="search" size={17} />
            <input autoFocus role="combobox" aria-label={searchLabel} aria-autocomplete="list"
              aria-expanded="true" aria-controls={`${id}-list`}
              aria-activedescendant={active >= 0 ? `${id}-option-${active}` : undefined}
              placeholder={searchPlaceholder} value={query} onKeyDown={onKeyDown}
              onChange={(event) => {
                requestId.current++;
                setQuery(event.target.value);
                setItems([]);
                setHasMore(false);
                setActive(-1);
                setStatus("loading");
              }} />
          </div>
          <div className={styles.list} id={`${id}-list`} role="listbox" aria-label={searchLabel}>
            {items.map((item, index) => (
              <div id={`${id}-option-${index}`} role="option" aria-selected={active === index} key={item.value}
                className={`${styles.option} ${active === index ? styles.active : ""}`}
                onMouseMove={() => setActive(index)} onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(index)}>
                <span>{item.label}</span>{item.description ? <small>{item.description}</small> : null}
              </div>
            ))}
          </div>
          {status === "loading" ? <p className={styles.status} role="status">{loadingLabel}</p> : null}
          {status === "ready" && !items.length ? <p className={styles.status}>{emptyLabel}</p> : null}
          {status === "error" ? <div className={styles.status} role="alert">{errorLabel}{" "}
            <button type="button" onClick={() => { setItems([]); setStatus("loading"); setRetry((value) => value + 1); }}>{retryLabel}</button>
          </div> : null}
          {status === "ready" && hasMore ? <button className={styles.more} type="button" onClick={() => void loadMore()}>{loadMoreLabel}</button> : null}
        </div>
      ) : null}
    </div>
  );
}
