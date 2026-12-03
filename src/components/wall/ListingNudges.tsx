import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GateBullets, SignUpActions, useAccountGate } from "@/components/opportunities/SignInPrompt";
import { useAuth } from "@/hooks/useAuth";
import {
  dismissStickyBar,
  gated,
  markMeterShown,
  meterDue,
  recordListingOpen,
  stickyBarDismissed,
} from "@/lib/accountWall";
import { trackWallShown } from "@/lib/accountWallTracking";

/**
 * Signed-out listing visitors, never a block and never on load:
 *  - a one-line sign-up bar on phones while the top of the page is on screen (dismissible for the session)
 *  - after 3 different listings in a session (then every 3 more), a small dismissible bottom sheet that appears
 *    once they scroll or have stayed a few seconds
 * Renders nothing for signed-in students, or when the switch is off.
 */
export function ListingNudges({ slug }: { slug: string | undefined }) {
  const { user, isReady } = useAuth();
  const on = gated(user, isReady);
  const { ensure, gate } = useAccountGate();
  const [count, setCount] = useState(0);
  const [engaged, setEngaged] = useState(false);
  const [meterOpen, setMeterOpen] = useState(false);
  const [barOpen, setBarOpen] = useState(() => !stickyBarDismissed());
  const [nearTop, setNearTop] = useState(true);

  // Count this listing once per session.
  useEffect(() => {
    if (!on || !slug) return;
    setCount(recordListingOpen(slug));
    setEngaged(false);
    setMeterOpen(false);
  }, [on, slug]);

  // "After interaction": a scroll, or a few seconds on the page.
  useEffect(() => {
    if (!on) return;
    const onScroll = () => {
      setNearTop(window.scrollY < 400);
      if (window.scrollY > 150) setEngaged(true);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    const t = window.setTimeout(() => setEngaged(true), 8000);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(t);
    };
  }, [on, slug]);

  useEffect(() => {
    if (!on || !engaged || meterOpen || !count || !meterDue(count)) return;
    markMeterShown(count);
    setMeterOpen(true);
    trackWallShown("listing", "meter");
  }, [on, engaged, count, meterOpen]);

  if (!on) return null;

  return (
    <>
      {barOpen && nearTop && !meterOpen && (
        <div
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background px-4 pt-2.5 sm:hidden"
          style={{ paddingBottom: "calc(0.625rem + env(safe-area-inset-bottom))" }}
          data-testid="signup-bar"
        >
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 text-ui text-foreground">Free account: get the application link and openings alerts.</p>
            <Button size="sm" className="shrink-0" onClick={() => ensure("save places and get the application link", { trigger: "sticky_bar" })}>
              Sign up free
            </Button>
            <button
              type="button"
              aria-label="Dismiss"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
              onClick={() => {
                dismissStickyBar();
                setBarOpen(false);
              }}
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}

      {meterOpen && (
        <section
          aria-label="Save the places you've looked at"
          data-testid="meter-sheet"
          className="fixed inset-x-0 bottom-0 z-40 max-h-[80dvh] overflow-y-auto rounded-t-xl border-t border-border-strong bg-surface p-5 shadow-lg sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[22rem] sm:rounded-xl sm:border"
          style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom))" }}
        >
          <button
            type="button"
            aria-label="Close"
            className="absolute right-2 top-2 inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
            onClick={() => setMeterOpen(false)}
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <h2 className="pr-8 font-display text-h4 font-medium leading-tight text-foreground">
            You've looked at {count} places. Save them so you don't lose track.
          </h2>
          <GateBullets />
          <SignUpActions trigger="meter" />
        </section>
      )}
      {gate}
    </>
  );
}
