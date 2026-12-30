"use client";

import { useTranslation } from "../lib/useTranslation";
import { CookingPot } from "./CookingPot";
import styles from "./PageSpinner.module.scss";

type PageSpinnerProps = {
  label?: string;
  fullPage?: boolean;
  /** Covers the nearest positioned parent instead of taking up space on the page. */
  overlay?: boolean;
  size?: "sm" | "md" | "lg";
};

export function PageSpinner({
  label,
  fullPage = false,
  overlay = false,
  size = "md",
}: PageSpinnerProps) {
  const { t } = useTranslation();
  const sizeClass =
    size === "sm" ? styles.sizeSm : size === "lg" ? styles.sizeLg : styles.sizeMd;

  const spinner = (
    <div
      className={`${styles.wrap} ${sizeClass} ${fullPage ? styles.fullPage : ""}`}
      role="status"
      aria-live="polite"
    >
      <CookingPot className={styles.pot} />
      <span className={styles.label}>{label ?? t("loading")}</span>
    </div>
  );

  return overlay ? <div className={styles.overlay}>{spinner}</div> : spinner;
}
