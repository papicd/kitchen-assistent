"use client";

import { KeyboardEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";
import styles from "./Dropdown.module.scss";

export type DropdownOption = {
  value: string;
  label: string;
  action?: boolean;
  disabled?: boolean;
};

type Props = {
  label: string;
  placeholder: string;
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  onOpen?: () => void;
  disabled?: boolean;
};

type Placement = { left: number; width: number; top?: number; bottom?: number; maxHeight: number };

export function Dropdown({ label, placeholder, value, options, onChange, onOpen, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const [activeValue, setActiveValue] = useState<string | null>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const typeahead = useRef({ text: "", time: 0 });
  const id = useId();
  const selected = options.find((option) => option.value === value && !option.action);
  const activeIndex = options.findIndex((option) => option.value === activeValue && !option.disabled);

  if (disabled && open) setOpen(false);

  function showMenu(last = false) {
    if (disabled) return;
    const selectedIndex = options.findIndex((option) => option.value === value && !option.disabled && !option.action);
    const enabled = options.map((option, index) => option.disabled ? -1 : index).filter((index) => index >= 0);
    const index = selectedIndex >= 0 ? selectedIndex : (last ? enabled[enabled.length - 1] : enabled[0]) ?? -1;
    setActiveValue(options[index]?.value ?? null);
    setOpen(true);
    onOpen?.();
  }

  function select(index: number) {
    const option = options[index];
    if (!option || option.disabled) return;
    setOpen(false);
    onChange(option.value);
  }

  function move(direction: 1 | -1) {
    if (!options.length) return;
    for (let step = 1; step <= options.length; step++) {
      const start = activeIndex < 0 && direction === -1 ? 0 : activeIndex;
      const index = (start + direction * step + options.length * 2) % options.length;
      if (!options[index].disabled) {
        setActiveValue(options[index].value);
        break;
      }
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) showMenu(event.key === "ArrowUp");
      else move(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open) select(activeIndex);
      else showMenu();
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === "Tab") {
      setOpen(false);
    } else if ((event.key === "Home" || event.key === "End") && open) {
      event.preventDefault();
      const enabled = options.map((option, index) => option.disabled ? -1 : index).filter((index) => index >= 0);
      const index = (event.key === "Home" ? enabled[0] : enabled[enabled.length - 1]) ?? -1;
      setActiveValue(options[index]?.value ?? null);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      const text = (now - typeahead.current.time < 700 ? typeahead.current.text : "") + event.key.toLocaleLowerCase();
      typeahead.current = { text, time: now };
      const index = options.findIndex((option) => !option.disabled && option.label.toLocaleLowerCase().startsWith(text));
      if (index >= 0) {
        event.preventDefault();
        if (!open) {
          setOpen(true);
          onOpen?.();
        }
        setActiveValue(options[index].value);
      }
    }
  }

  useLayoutEffect(() => {
    if (!open) return;
    function updatePlacement() {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const gap = 6;
      const padding = 8;
      const above = Math.max(0, rect.top - padding - gap);
      const below = Math.max(0, window.innerHeight - rect.bottom - padding - gap);
      const upward = below < 240 && above > below;
      setPlacement({
        left: Math.max(padding, Math.min(rect.left, window.innerWidth - rect.width - padding)),
        width: Math.min(rect.width, window.innerWidth - padding * 2),
        ...(upward ? { bottom: window.innerHeight - rect.top + gap } : { top: rect.bottom + gap }),
        maxHeight: Math.min(280, upward ? above : below),
      });
    }
    updatePlacement();
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    return () => {
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      const target = event.target;
      if (target instanceof Node && !triggerRef.current?.contains(target) && !listRef.current?.contains(target)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);

  useEffect(() => {
    if (open && activeIndex >= 0) {
      document.getElementById(`${id}-option-${activeIndex}`)?.scrollIntoView?.({ block: "nearest" });
    }
  }, [activeIndex, id, open]);

  const expanded = open && !disabled;
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={label}
        aria-expanded={expanded}
        aria-controls={expanded ? `${id}-list` : undefined}
        aria-activedescendant={expanded && activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined}
        aria-haspopup="listbox"
        disabled={disabled}
        className={styles.trigger}
        onClick={() => open ? setOpen(false) : showMenu()}
        onKeyDown={handleKeyDown}
      >
        <span className={selected ? styles.value : styles.placeholder}>{selected?.label ?? placeholder}</span>
        <span className={`${styles.chevron} ${expanded ? styles.chevronOpen : ""}`}><Icon name="chevronDown" size={17} /></span>
      </button>
      {expanded && placement ? createPortal(
        <div ref={listRef} id={`${id}-list`} role="listbox" aria-label={label} className={styles.menu} style={placement}>
          {options.map((option, index) => (
            <div
              key={option.value}
              id={`${id}-option-${index}`}
              role="option"
              aria-selected={!option.action && option.value === value}
              aria-disabled={option.disabled || undefined}
              className={`${styles.option} ${index === activeIndex ? styles.active : ""} ${option.action ? styles.action : ""}`}
              onMouseMove={() => { if (!option.disabled) setActiveValue(option.value); }}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => select(index)}
            >
              {option.action ? <Icon name="plus" size={16} /> : null}
              <span>{option.label}</span>
              {!option.action && option.value === value ? <Icon name="check" size={16} /> : null}
            </div>
          ))}
        </div>,
        document.body,
      ) : null}
    </>
  );
}
