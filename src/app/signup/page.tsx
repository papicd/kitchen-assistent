"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Icon } from "../../components/Icon";
import { PageSpinner } from "../../components/PageSpinner";
import { signup } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useTranslation } from "../../lib/useTranslation";
import styles from "../page.module.scss";

export default function SignupPage() {
  const router = useRouter();
  const { saveAuth, showApiError, showSuccess } = useAuth();
  const { t } = useTranslation();
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);

    try {
      const auth = await signup({
        firstName: String(formData.get("firstName")),
        lastName: String(formData.get("lastName")),
        username: String(formData.get("username")),
        email: String(formData.get("email")),
        password: String(formData.get("password")),
      });
      saveAuth(auth);
      showSuccess(t("accountCreated"));
      // Keep the spinner until the home page replaces this one.
      router.push("/");
    } catch (signupError) {
      setIsSubmitting(false);
      showApiError(signupError, t("registrationFailed"));
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.authShell}>
        <section className={styles.authCard}>
          <span className={styles.authIcon}>
            <Icon name="userPlus" size={26} />
          </span>
          <h1>{t("registerTitle")}</h1>
          <p className={styles.authLead}>{t("registerDescription")}</p>

          <form className={styles.form} onSubmit={handleSubmit}>
            <div className={styles.fieldRow}>
              <div className={styles.field}>
                <label htmlFor="firstName">{t("firstName")}</label>
                <input id="firstName" name="firstName" required autoComplete="given-name" />
              </div>
              <div className={styles.field}>
                <label htmlFor="lastName">{t("lastName")}</label>
                <input id="lastName" name="lastName" required autoComplete="family-name" />
              </div>
            </div>
            <div className={styles.field}>
              <label htmlFor="username">{t("username")}</label>
              <input id="username" name="username" required autoComplete="username" />
            </div>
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
                autoComplete="new-password"
              />
            </div>
            <button className={styles.button} disabled={isSubmitting}>{t("registerButton")}</button>
          </form>

          <p className={styles.authFooter}>
            {t("alreadyHaveAccount")} <Link href="/login">{t("login")}</Link>
          </p>
        </section>
        {isSubmitting ? <PageSpinner overlay label={t("pleaseWait")} /> : null}
      </div>
    </main>
  );
}
