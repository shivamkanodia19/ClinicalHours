import { Link } from "react-router-dom";
import { formatDisplayDate } from "@/lib/journal/dates";
import type { HoursLogMoment } from "./useJournal";

const SHOWN = 20;

/** "12 sessions, 3 with notes". Exported for tests. */
export function momentsSummary(moments: Pick<HoursLogMoment, "moment">[]): string {
  const withNotes = moments.filter((m) => m.moment.trim()).length;
  return `${moments.length} ${moments.length === 1 ? "session" : "sessions"}, ${withNotes} with ${withNotes === 1 ? "a note" : "notes"}`;
}

/** Recent sessions from the hours log, shown read-only. Sessions without a note say so instead of disappearing. */
export function HoursLogMoments({ moments, defaultOpen }: { moments: HoursLogMoment[]; defaultOpen: boolean }) {
  if (!moments.length) return null;
  return (
    <details open={defaultOpen} className="group rounded-lg border border-border bg-surface">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-base font-semibold [&::-webkit-details-marker]:hidden">
        <span>
          From your hours log <span className="font-normal tabular-nums text-muted-foreground">({momentsSummary(moments)})</span>
        </span>
        <span className="text-meta font-normal text-muted-foreground group-open:hidden">Show</span>
        <span className="hidden text-meta font-normal text-muted-foreground group-open:inline">Hide</span>
      </summary>
      <p className="border-t border-border px-3 py-2 text-meta text-muted-foreground">
        Read-only here. Edit these notes in your hours log; journal exports leave them out.
      </p>
      <ul className="divide-y divide-border border-t border-border">
        {moments.slice(0, SHOWN).map((m) => (
          <li key={m.id} className="px-3 py-2.5">
            <div className="flex flex-wrap items-baseline gap-x-2 text-meta text-muted-foreground">
              <time dateTime={m.entry_date} className="tabular-nums">
                {formatDisplayDate(m.entry_date)}
              </time>
              {m.hours != null && <span className="tabular-nums">{m.hours} {m.hours === 1 ? "hour" : "hours"}</span>}
              {m.site && <span>{m.site}</span>}
            </div>
            {m.moment ? (
              <p className="mt-0.5 whitespace-pre-wrap text-sm">{m.moment}</p>
            ) : (
              <p className="mt-0.5 text-sm text-muted-foreground">
                No note on this session.{" "}
                <Link to="/hours" className="link">
                  Add one in your hours log
                </Link>
              </p>
            )}
          </li>
        ))}
      </ul>
      {moments.length > SHOWN && (
        <p className="border-t border-border px-3 py-2 text-meta text-muted-foreground">Showing the {SHOWN} most recent.</p>
      )}
    </details>
  );
}
