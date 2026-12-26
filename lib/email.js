// Server-only helper. It is deliberately not a "use server" module: exporting it
// as a server action would let anyone send mail from this app's account.
import { Resend } from "resend";

export async function sendEmail({ to, subject, react }) {
  const resend = new Resend(process.env.RESEND_API_KEY);

  // The Resend SDK reports API failures in `error` instead of throwing.
  const { data, error } = await resend.emails.send({
    from: process.env.RESEND_FROM_EMAIL || "Finance App <onboarding@resend.dev>",
    to,
    subject,
    react,
  });

  if (error) {
    throw new Error(`Failed to send email: ${error.message}`);
  }

  return data;
}
