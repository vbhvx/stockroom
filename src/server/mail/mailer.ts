import { db } from "@/db/client";
import { devEmails } from "@/db/schema";
import { newId } from "../security/crypto";

export interface OutgoingMail {
  to: string;
  subject: string;
  body: string;
  /** The action link in the message (verify, reset). Kept apart so the dev outbox and tests can read it. */
  link?: string;
}

export const appUrl = () =>
  (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");

/**
 * Development mailer. No mail provider is configured, so nothing is ever sent: the message is logged to the
 * console and, outside production, stored in `dev_emails` so /dev/mail and the tests can read it.
 */
export async function sendMail(mail: OutgoingMail): Promise<void> {
  console.info(`[mail] to=${mail.to} subject="${mail.subject}"${mail.link ? ` link=${mail.link}` : ""}`);
  if (process.env.NODE_ENV !== "production" || process.env.MAIL_DEV_OUTBOX === "1") {
    await db.insert(devEmails).values({
      id: newId("mail"),
      toEmail: mail.to,
      subject: mail.subject,
      body: mail.body,
      link: mail.link ?? null,
    });
  }
}

export const verifyEmailMail = (to: string, token: string): OutgoingMail => {
  const link = `${appUrl()}/verify-email?token=${token}`;
  return { to, subject: "Confirm your email for Stockroom", body: `Confirm your email address to unlock API keys and emailed codes.\n\n${link}\n\nThe link works once and expires in 24 hours.`, link };
};

export const resetPasswordMail = (to: string, token: string, invited = false): OutgoingMail => {
  const link = `${appUrl()}/reset-password?token=${token}`;
  return {
    to,
    subject: invited ? "Set your Stockroom password" : "Reset your Stockroom password",
    body: `${invited ? "You were added to a Stockroom organization. Choose your password with this link." : "Use this link to choose a new password. You will be signed out everywhere."}\n\n${link}\n\nIf you did not expect this, ignore this message. The link expires in 1 hour.`,
    link,
  };
};

export const otpMail = (to: string, code: string): OutgoingMail => ({
  to,
  subject: `Your Stockroom code: ${code}`,
  body: `Your sign-in code is ${code}. It expires in 10 minutes. If you did not try to sign in, change your password.`,
});
