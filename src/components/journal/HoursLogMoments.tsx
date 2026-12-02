import { formatDisplayDate } from "@/lib/journal/dates";
import type { HoursLogMoment } from "./useJournal";

/** Reflections written in the hours log, shown read-only so nothing a student wrote disappears. */
export function HoursLogMoments({ moments, defaultOpen }: { moments: HoursLogMoment[]; defaultOpen: boolean }) {
  if (!moments.length) return null;
  return (
    <details open={defaultOpen} className="group rounded-lg border border-border bg-surface">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-base font-semibold [&::-webkit-details-marker]:hidden">
        <span>
          From your hours log <span className="font-normal tabular-nums text-muted-foreground">({moments.length})</span>
        </span>
        <span className="text-meta font-normal text-muted-foreground group-open:hidden">Show</span>
        <span className="hidden text-meta font-normal text-muted-foreground group-open:inline">Hide</span>
      </summary>
      <ul className="divide-y divide-border border-t border-border">
        {moments.map((m) => (
          <li key={m.id} className="px-3 py-2.5">
            <div className="flex flex-wrap items-baseline gap-x-2 text-meta text-muted-foreground">
              <time dateTime={m.entry_date} className="tabular-nums">
                {formatDisplayDate(m.entry_date)}
              </time>
              {m.hours != null && <span className="tabular-nums">{m.hours} {m.hours === 1 ? "hour" : "hours"}</span>}
              {m.site && <span>{m.site}</span>}
            </div>
            <p className="mt-0.5 whitespace-pre-wrap text-sm">{m.moment}</p>
          </li>
        ))}
      </ul>
      <p className="border-t border-border px-3 py-2 text-meta text-muted-foreground">
        Edit these in your hours log. They are not included in journal exports.
      </p>
    </details>
  );
}
