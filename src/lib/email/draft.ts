/** Admin email composer: what the send-announcement function expects for a draft. */
export type Draft = { mode: "back_online" | "custom"; subject: string; body: string; buttonLabel: string; buttonPath: string };

/** The request body send-announcement expects for a draft (shared by preview, test and send). */
export function draftPayload(d: Draft): Record<string, unknown> {
  if (d.mode === "back_online") return { template: "back_online" };
  const p: Record<string, unknown> = { template: "custom", subject: d.subject, body: d.body };
  if (d.buttonLabel.trim() || d.buttonPath.trim()) {
    p.button_label = d.buttonLabel;
    p.button_path = d.buttonPath;
  }
  return p;
}

/** What is wrong with a draft before it can be previewed or sent, or null. */
export function draftProblem(d: Draft): string | null {
  if (d.mode === "back_online") return null;
  if (!d.subject.trim()) return "Add a subject.";
  if (!d.body.trim()) return "Write the message.";
  if (d.subject.length > 150) return "Keep the subject under 150 characters.";
  const hasLabel = !!d.buttonLabel.trim();
  const hasPath = !!d.buttonPath.trim();
  if (hasLabel !== hasPath) return "A button needs both a label and a link.";
  if (hasPath && !d.buttonPath.trim().startsWith("/")) return "Button link must be a page on the site, starting with /.";
  return null;
}
