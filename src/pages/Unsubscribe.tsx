import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, XCircle } from "lucide-react";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type State = "confirm" | "working" | "done" | "invalid" | "error";

/**
 * Public page linked from every mass email: /unsubscribe?token=<uuid>.
 * Requires a click: email security scanners open links automatically, so
 * unsubscribing on page load would opt people out who never asked.
 */
export default function Unsubscribe() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [state, setState] = useState<State>(UUID.test(token) ? "confirm" : "invalid");

  const unsubscribe = async () => {
    setState("working");
    const client = supabase as unknown as {
      rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
    };
    const { data, error } = await client.rpc("email_unsubscribe", { p_token: token });
    setState(error ? "error" : data === true ? "done" : "invalid");
  };

  const ok = state === "done";
  return (
    <main className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <SEO title="Unsubscribe" noindex />
      {state === "confirm" || state === "working" ? (
        <>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Unsubscribe from ClinicalHours emails?</h1>
          <p className="text-muted-foreground">
            You'll stop getting saved-place alerts, reminders, weekly summaries, new places near you and news. Account and security emails (like password resets) still come through.
          </p>
          <Button onClick={() => void unsubscribe()} disabled={state === "working"}>
            {state === "working" ? "Updating…" : "Unsubscribe"}
          </Button>
        </>
      ) : (
        <>
          {ok ? (
            <CheckCircle2 className="h-10 w-10 text-success" aria-hidden="true" />
          ) : (
            <XCircle className="h-10 w-10 text-destructive" aria-hidden="true" />
          )}
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            {ok ? "You're unsubscribed" : state === "error" ? "Something went wrong" : "This link isn't valid"}
          </h1>
          <p role="status" className="text-muted-foreground">
            {ok
              ? "You won't get saved-place alerts, reminders, weekly summaries, new places near you or news from ClinicalHours anymore. Account and security emails (like password resets) still come through. You can turn them back on any time in your settings (you'll need to sign in)."
              : state === "error"
                ? "We couldn't update your preferences. Try again, or sign in and turn emails off in your settings."
                : "The unsubscribe link is invalid or expired. Sign in and turn emails off in your settings."}
          </p>
          {ok && (
            <p className="text-muted-foreground">
              Changed your mind?{" "}
              <Link to="/settings?tab=notifications" className="link font-medium">
                Turn emails back on
              </Link>
            </p>
          )}
          {state === "error" && <Button onClick={() => void unsubscribe()}>Try again</Button>}
          {!ok && (
            <Button asChild variant="outline">
              <Link to="/settings?tab=notifications">Email settings</Link>
            </Button>
          )}
        </>
      )}
    </main>
  );
}
