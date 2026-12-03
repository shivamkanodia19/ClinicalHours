import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { trackFeature } from "@/lib/tracking";
import { eventLinkLabel, eventMessage, unseen, useSavedEvents, type SavedEvent } from "@/lib/savedAlerts";
import { BentoCard } from "./BentoCard";

/**
 * Changes at places the student saved (a place started taking applications, opening soon, or closed).
 * Shows the unseen events and hides when there are none. Events are marked seen once the card has been shown,
 * but this visit keeps listing them, so nothing vanishes under the student's eyes.
 */
export function SavedChangesCard({ className }: { className?: string }) {
  const { events, ready, markSeen } = useSavedEvents();
  const [shown, setShown] = useState<SavedEvent[] | null>(null);

  useEffect(() => {
    if (!ready || shown !== null) return;
    setShown(unseen(events).slice(0, 10));
  }, [events, ready, shown]);

  useEffect(() => {
    if (!shown || shown.length === 0) return;
    trackFeature("dashboard", "saved_changes_shown", { count: shown.length });
    const t = window.setTimeout(() => void markSeen(shown.map((e) => e.id)), 3000);
    return () => window.clearTimeout(t);
  }, [shown, markSeen]);

  if (!shown || shown.length === 0) return null;
  return <SavedChangesView events={shown} className={className} />;
}

/** The card itself, for events already in hand (the live card above and the dev preview page). */
export function SavedChangesView({ events, className }: { events: SavedEvent[]; className?: string }) {
  return (
    <BentoCard title="Changes at your saved places" className={className}>
      <ul className="divide-y divide-border rounded-md border border-border bg-surface">
        {events.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
            <p className="min-w-0 flex-1 basis-56 text-ui text-foreground">{eventMessage(e)}</p>
            {e.slug && (
              <Link
                to={`/opportunities/${e.slug}`}
                className="link shrink-0 text-ui font-medium"
                onClick={() => trackFeature("dashboard", "saved_change_clicked", { to: e.toStatus })}
              >
                {eventLinkLabel(e)}
              </Link>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-meta text-muted-foreground">We check each site's own page. Confirm on their site before you apply.</p>
    </BentoCard>
  );
}

export default SavedChangesCard;
