"use client";

import { useTranslation } from "../lib/useTranslation";
import { Icon } from "./Icon";
import styles from "./SuccessDialog.module.scss";

type Props = {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction: () => void;
};

export function SuccessDialog({
  title,
  description,
  actionLabel,
  onAction,
}: Props) {
  const { t } = useTranslation();

  return (
    <div className={styles.overlay} onClick={onAction}>
      <div
        className={styles.dialog}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="success-dialog-title"
      >
        <div className={styles.header}>
          <div className={styles.icon} aria-hidden="true">
            <Icon name="checkCircle" size={30} />
          </div>
          <div>
            <h2 id="success-dialog-title" className={styles.title}>
              {title}
            </h2>
            {description && <p className={styles.description}>{description}</p>}
          </div>
        </div>
        <div className={styles.actions}>
          <button className={styles.button} type="button" onClick={onAction}>
            {actionLabel ?? t("continue")}
          </button>
        </div>
      </div>
    </div>
  );
}

