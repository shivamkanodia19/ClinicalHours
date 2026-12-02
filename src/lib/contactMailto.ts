import { SUPPORT_EMAIL } from "@/lib/site";

const MAX_BODY = 1500;

/** A mailto: link that carries the contact-form draft, for when sending from the site fails. */
export function contactMailto(draft: { name: string; email: string; subject: string; message: string }): string {
  const subject = draft.subject.trim() || "ClinicalHours contact";
  const lines = [draft.message.trim()];
  const who = [draft.name.trim(), draft.email.trim()].filter(Boolean).join(" · ");
  if (who) lines.push("", `From: ${who}`);
  const body = lines.join("\n").slice(0, MAX_BODY);
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
