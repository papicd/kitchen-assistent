"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Icon } from "../../components/Icon";
import { PageSpinner } from "../../components/PageSpinner";
import { login } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useTranslation } from "../../lib/useTranslation";
import styles from "../page.module.scss";

export default function LoginPage() {
  const router = useRouter();
  const { saveAuth, showApiError, showSuccess } = useAuth();
  const { t } = useTranslation();
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);

    try {
      const auth = await login(
        String(formData.get("email")),
        String(formData.get("password")),
      );
      saveAuth(auth);
      showSuccess(t("signedIn"));
      // Keep the spinner until the home page replaces this one.
      router.push("/");
    } catch (loginError) {
      setIsSubmitting(false);
      showApiError(loginError, t("loginFailed"));
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.authShell}>
        <section className={styles.authCard}>
          <span className={styles.authIcon}>
            <Icon name="login" size={26} />
          </span>
          <h1>{t("loginTitle")}</h1>
          <p className={styles.authLead}>{t("loginDescription")}</p>

          <form className={styles.form} onSubmit={handleSubmit}>
            <div className={styles.field}>
              <label htmlFor="email">{t("email")}</label>
              <input id="email" name="email" required type="email" autoComplete="email" />
            </div>
            <div className={styles.field}>
              <label htmlFor="password">{t("password")}</label>
              <input
                id="password"
                name="password"
                required
                type="password"
                autoComplete="current-password"
              />
            </div>
            <p className={styles.authLinkRow}>
              <Link href="/forgot-password">{t("forgotPasswordLink")}</Link>
            </p>
            <button className={styles.button} disabled={isSubmitting}>{t("loginButton")}</button>
          </form>

          <p className={styles.authFooter}>
            {t("noAccount")} <Link href="/signup">{t("registerNow")}</Link>
          </p>
        </section>
        {isSubmitting ? <PageSpinner overlay label={t("pleaseWait")} /> : null}
      </div>
    </main>
  );
}
