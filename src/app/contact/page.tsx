"use client";

import { FormEvent, useState } from "react";
import { Icon } from "@/components/Icon";
import { PageSpinner } from "@/components/PageSpinner";
import { useAuth } from "@/lib/auth";
import { useTranslation } from "@/lib/useTranslation";
import styles from "../page.module.scss";

export default function ContactPage() {
  const { showApiError, showSuccess } = useAuth();
  const { t } = useTranslation();
  const [sending, setSending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);

    const form = event.currentTarget;
    const formData = new FormData(form);

    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: String(formData.get("name") ?? ""),
          email: String(formData.get("email") ?? ""),
          subject: String(formData.get("subject") ?? ""),
          message: String(formData.get("message") ?? ""),
        }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        showApiError(new Error(data?.error ?? t("contactSendError")), t("contactSendError"));
        return;
      }

      form.reset();
      showSuccess(
        data?.devMode
          ? t("contactSendSuccessDev")
          : t("contactSendSuccess"),
      );
    } catch (sendError) {
      showApiError(sendError, t("contactSendError"));
    } finally {
      setSending(false);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.authShell}>
        <section className={`${styles.authCard} ${styles.authCardWide}`}>
          <span className={styles.authIcon}>
            <Icon name="message" size={26} />
          </span>
          <h1>{t("contactTitle")}</h1>
          <p className={styles.authLead}>{t("contactDescription")}</p>

          <form className={styles.form} onSubmit={handleSubmit}>
            <div className={styles.fieldRow}>
              <div className={styles.field}>
                <label htmlFor="name">{t("contactName")}</label>
                <input id="name" name="name" required autoComplete="name" />
              </div>
              <div className={styles.field}>
                <label htmlFor="email">{t("contactEmail")}</label>
                <input id="email" name="email" type="email" required autoComplete="email" />
              </div>
            </div>
            <div className={styles.field}>
              <label htmlFor="subject">{t("contactSubject")}</label>
              <input id="subject" name="subject" required />
            </div>
            <div className={styles.field}>
              <label htmlFor="message">{t("contactMessage")}</label>
              <textarea id="message" name="message" required rows={6} />
            </div>

            <button className={styles.button} type="submit" disabled={sending}>
              <Icon name="send" size={18} />
              {sending ? t("sending") : t("sendMail")}
            </button>
          </form>
        </section>
        {sending ? <PageSpinner overlay label={t("sending")} /> : null}
      </div>
    </main>
  );
}

