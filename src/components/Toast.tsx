import { Icon, type IconName } from "./Icon";
import styles from "./Toast.module.scss";

type ToastProps = {
  title: string;
  message: string;
  variant?: "info" | "success" | "error";
};

const VARIANT_ICONS: Record<NonNullable<ToastProps["variant"]>, IconName> = {
  info: "info",
  success: "checkCircle",
  error: "alertCircle",
};

export function Toast({ title, message, variant = "info" }: ToastProps) {
  return (
    <div className={`${styles.toast} ${styles[variant]}`} role="status" aria-live="polite">
      <span className={styles.icon} aria-hidden="true">
        <Icon name={VARIANT_ICONS[variant]} size={20} />
      </span>
      <div className={styles.body}>
        <p className={styles.title}>{title}</p>
        <p className={styles.message}>{message}</p>
      </div>
    </div>
  );
}
