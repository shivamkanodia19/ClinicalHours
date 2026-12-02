import { useState } from "react";
import { X } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sanitizeTextInput } from "@/lib/inputValidation";
import { trackFeature } from "@/lib/tracking";
import { useStudentProfile } from "@/components/profile/useStudentProfile";
import { heardPromptKey, shouldAskExisting } from "./heardAboutLogic";

function readDismissed(userId: string | undefined) {
  if (!userId) return false;
  try {
    return localStorage.getItem(heardPromptKey(userId)) != null;
  } catch {
    return false;
  }
}

/** One-time dashboard card asking existing students how they found ClinicalHours. Free text, skippable. */
export function HeardAboutPrompt() {
  const { user } = useAuth();
  const { profile, canEdit, userId, update } = useStudentProfile();
  const [dismissed, setDismissed] = useState(() => readDismissed(userId));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [thanks, setThanks] = useState(false);

  const show = shouldAskExisting({
    canEdit,
    heardAbout: profile?.heard_about,
    profileLoaded: !!profile,
    userCreatedAt: user?.created_at,
    dismissed: dismissed || readDismissed(userId),
  });

  const close = (how: "dismissed" | "answered") => {
    if (userId) {
      try {
        localStorage.setItem(heardPromptKey(userId), how);
      } catch {
        /* private mode: the card may show again next visit */
      }
    }
    setDismissed(true);
  };

  if (thanks) {
    return (
      <p role="status" className="mb-6 text-ui text-success">
        Thanks! That helps us reach more students.
      </p>
    );
  }
  if (!show) return null;

  const send = async () => {
    const h = sanitizeTextInput(text).trim().slice(0, 500);
    if (!h || busy) return;
    setBusy(true);
    const ok = await update({ heard_about: h, heard_about_at: new Date().toISOString() });
    setBusy(false);
    if (!ok) return;
    trackFeature("onboarding", "heard_about_answered", { source: "existing_prompt" });
    close("answered");
    setThanks(true);
  };

  return (
    <section aria-labelledby="heard-prompt" className="relative mb-6 rounded-lg border border-border bg-surface p-4">
      <button
        type="button"
        aria-label="Not now"
        className="absolute right-2 top-2 rounded p-1 text-muted-foreground hover:text-foreground"
        onClick={() => {
          trackFeature("onboarding", "heard_about_dismissed", { source: "existing_prompt" });
          close("dismissed");
        }}
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
      <Label id="heard-prompt" htmlFor="heard-prompt-input" className="text-ui font-medium text-foreground">
        Quick question: how did you hear about ClinicalHours?
      </Label>
      <p className="mt-1 text-meta text-muted-foreground">One line is plenty. It helps us reach more students like you.</p>
      <form
        className="mt-3 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <Input
          id="heard-prompt-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          placeholder="A friend, my advisor, TikTok, a Google search..."
          className="h-10"
        />
        <Button type="submit" disabled={!text.trim() || busy}>
          {busy ? "Sending..." : "Send"}
        </Button>
      </form>
    </section>
  );
}
