import { useId, useState } from "react";
import { useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FEEDBACK_MAX, feedbackPage, validateFeedback } from "@/lib/feedback";
import { submitFeedback } from "@/lib/feedbackApi";
import { trackFeature } from "@/lib/tracking";

interface Props {
  kind: "wish" | "milestone";
  /** Accessible name for the box (not shown). */
  label: string;
  placeholder?: string;
  rows?: number;
  autoFocus?: boolean;
  /** Called once after a successful send. */
  onSent?: () => void;
  /** Shown instead of the form after sending. Default: the standard thanks line. */
  hideThanks?: boolean;
}

export const FEEDBACK_THANKS = "Thanks. We read every one.";
export const FEEDBACK_PLACEHOLDER = "A feature, a fix, a place we're missing, anything.";

/** Free-response box. Text is sent as plain text and only the owner can read it. Never a modal by itself, never blocking. */
export function FeedbackForm({ kind, label, placeholder = FEEDBACK_PLACEHOLDER, rows = 2, autoFocus, onSent, hideThanks }: Props) {
  const { pathname } = useLocation();
  const id = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const send = async () => {
    const v = validateFeedback(text);
    if (!v.ok) {
      setError(v.error);
      return;
    }
    setBusy(true);
    setError(null);
    const r = await submitFeedback(v.body, feedbackPage(pathname), kind);
    setBusy(false);
    if (r === "ok") {
      trackFeature("feedback", "submitted", { kind });
      setText("");
      setSent(true);
      onSent?.();
    } else {
      setError(r === "rate_limited" ? "You've sent a few today. Try again tomorrow." : "Couldn't send that. Try again in a moment.");
    }
  };

  if (sent && !hideThanks) {
    return (
      <p role="status" className="text-ui text-foreground">
        {FEEDBACK_THANKS}
      </p>
    );
  }

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Textarea
        id={id}
        rows={rows}
        autoFocus={autoFocus}
        value={text}
        maxLength={FEEDBACK_MAX}
        placeholder={placeholder}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-err` : undefined}
        className="min-h-0 resize-y"
        onChange={(e) => {
          setText(e.target.value);
          if (error) setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void send();
          }
        }}
      />
      <div className="flex items-center justify-between gap-3">
        <p id={`${id}-err`} role={error ? "alert" : undefined} className="min-h-[1rem] text-meta text-destructive">
          {error}
        </p>
        <Button type="submit" size="sm" disabled={busy || !text.trim()}>
          {busy ? "Sending..." : "Send"}
        </Button>
      </div>
    </form>
  );
}
