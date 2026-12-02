import { useState } from "react";
import { useLocation } from "react-router-dom";
import { searchMissBody, feedbackPage } from "@/lib/feedback";
import { submitSearchMiss } from "@/lib/feedbackApi";
import { trackFeature } from "@/lib/tracking";

type Filters = Record<string, string | number | boolean | null | undefined>;

/**
 * Under a zero-result search: one tap sends what they searched for (query and filters, as plain text). Works signed
 * out; the server stores no account, IP or session with it. Nothing to type, so nothing to abandon.
 */
export function SearchMissAsk({ query, filters }: { query: string; filters: Filters }) {
  const { pathname } = useLocation();
  const [state, setState] = useState<"idle" | "sent">("idle");

  if (state === "sent") {
    return (
      <p role="status" className="mt-4 text-center text-meta text-muted-foreground">
        Thanks, noted. We'll look at what's missing.
      </p>
    );
  }
  return (
    <p className="mt-4 text-center text-meta text-muted-foreground">
      Didn&apos;t find what you were looking for?{" "}
      <button
        type="button"
        className="link"
        onClick={() => {
          void submitSearchMiss(searchMissBody(query, filters), feedbackPage(pathname));
          trackFeature("feedback", "submitted", { kind: "search_miss" });
          setState("sent");
        }}
      >
        Tell us what you searched for
      </button>
    </p>
  );
}
