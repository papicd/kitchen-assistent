"use client";

import { useTranslation } from "../lib/useTranslation";

export function SkipLink() {
  const { t } = useTranslation();

  return (
    <a className="skipLink" href="#main-content">
      {t("skipToContent")}
    </a>
  );
}
