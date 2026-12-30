"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { Icon } from "../../components/Icon";
import { PageSpinner } from "../../components/PageSpinner";
import { forgotPassword } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useTranslation } from "../../lib/useTranslation";
import styles from "../page.module.scss";

export default function ForgotPasswordPage() {
  const { showApiError, showSuccess } = useAuth();
  const { t } = useTranslation();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [devResetLink, setDevResetLink] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDevResetLink("");
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);

    try {
      const response = await forgotPassword(String(formData.get("email") ?? ""));
      showSuccess(t("forgotPasswordSuccess"));
      if (response.devResetLink) {
        setDevResetLink(response.devResetLink);
      }
    } catch (submitError) {
      showApiError(submitError, t("forgotPasswordRequestFailed"));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.authShell}>
        <section className={styles.authCard}>
          <span className={styles.authIcon}>
            <Icon name="mail" size={26} />
          </span>
          <h1>{t("forgotPasswordTitle")}</h1>
          <p className={styles.authLead}>{t("forgotPasswordDescription")}</p>

          <form className={styles.form} onSubmit={handleSubmit}>
            <div className={styles.field}>
              <label htmlFor="email">{t("email")}</label>
              <input id="email" name="email" required type="email" autoComplete="email" />
            </div>
            {devResetLink ? (
              <p className={styles.success}>
                {t("devResetLinkLabel")} <a href={devResetLink}>{t("openResetLink")}</a>
              </p>
            ) : null}

            <button className={styles.button} disabled={isSubmitting}>
              {isSubmitting ? t("sending") : t("sendResetLink")}
            </button>
          </form>

          <p className={styles.authFooter}>
            <Link href="/login">{t("backToLogin")}</Link>
          </p>
        </section>
        {isSubmitting ? <PageSpinner overlay label={t("sending")} /> : null}
      </div>
    </main>
  );
}

