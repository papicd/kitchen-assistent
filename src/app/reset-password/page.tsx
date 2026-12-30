"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Icon } from "../../components/Icon";
import { PageSpinner } from "../../components/PageSpinner";
import { resetPassword } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useTranslation } from "../../lib/useTranslation";
import styles from "../page.module.scss";

export default function ResetPasswordPage() {
  const { showApiError, showSuccess } = useAuth();
  const { t } = useTranslation();
  const searchParams = useSearchParams();
  const token = useMemo(() => searchParams.get("token")?.trim() ?? "", [searchParams]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!token) {
      setError(t("missingResetToken"));
      return;
    }

    const formData = new FormData(event.currentTarget);
    const newPassword = String(formData.get("newPassword") ?? "");
    const confirmPassword = String(formData.get("confirmPassword") ?? "");

    if (newPassword !== confirmPassword) {
      setError(t("passwordsDoNotMatch"));
      return;
    }

    setIsSubmitting(true);

    try {
      await resetPassword(token, newPassword);
      showSuccess(t("resetPasswordSuccess"));
      (event.currentTarget as HTMLFormElement).reset();
    } catch (submitError) {
      showApiError(submitError, t("resetPasswordRequestFailed"));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.authShell}>
        <section className={styles.authCard}>
          <span className={styles.authIcon}>
            <Icon name="shield" size={26} />
          </span>
          <h1>{t("resetPasswordTitle")}</h1>
          <p className={styles.authLead}>{t("resetPasswordDescription")}</p>

          <form className={styles.form} onSubmit={handleSubmit}>
            {!token ? <p className={styles.error}>{t("missingResetToken")}</p> : null}

            <div className={styles.field}>
              <label htmlFor="newPassword">{t("newPassword")}</label>
              <input
                id="newPassword"
                name="newPassword"
                required
                type="password"
                autoComplete="new-password"
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="confirmPassword">{t("confirmPassword")}</label>
              <input
                id="confirmPassword"
                name="confirmPassword"
                required
                type="password"
                autoComplete="new-password"
              />
            </div>

            {error ? <p className={styles.error}>{error}</p> : null}

            <button className={styles.button} disabled={isSubmitting || !token}>
              {isSubmitting ? t("saving") : t("resetPasswordButton")}
            </button>
          </form>

          <p className={styles.authFooter}>
            <Link href="/login">{t("backToLogin")}</Link>
          </p>
        </section>
        {isSubmitting ? <PageSpinner overlay label={t("saving")} /> : null}
      </div>
    </main>
  );
}

