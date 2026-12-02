import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { MAX_MEANINGFUL, type JournalEntry } from "@/lib/journal/types";
import { JournalEntryRow } from "./JournalEntryRow";
import type { SiteOption } from "./useJournal";

interface Props {
  entries: JournalEntry[];
  sites: SiteOption[];
  /** Set when the student has logged hours: the empty state offers to start an entry from the latest shift. */
  onStartFromShift?: () => void;
}

const selectClass = "h-9 rounded-md border border-border-strong bg-surface px-2 text-sm";

/** Searchable, filterable list of saved entries with inline edit and delete. */
export function JournalList({ entries, sites, onStartFromShift }: Props) {
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [site, setSite] = useState("");

  const tags = useMemo(() => [...new Set(entries.flatMap((e) => e.tags))].sort((a, b) => a.localeCompare(b)), [entries]);
  const siteLabels = useMemo(
    () => [...new Set(entries.map((e) => e.experience_label).filter((s): s is string => !!s))].sort((a, b) => a.localeCompare(b)),
    [entries],
  );
  const meaningful = useMemo(() => entries.filter((e) => e.is_most_meaningful).length, [entries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (tag && !e.tags.includes(tag)) return false;
      if (site && e.experience_label !== site) return false;
      if (!q) return true;
      return (
        e.body.toLowerCase().includes(q) ||
        (e.title ?? "").toLowerCase().includes(q) ||
        (e.experience_label ?? "").toLowerCase().includes(q)
      );
    });
  }, [entries, query, tag, site]);

  return (
    <section aria-labelledby="journal-entries">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 id="journal-entries" className="mr-auto text-base font-semibold">
          Your entries <span className="font-normal tabular-nums text-muted-foreground">({entries.length})</span>
        </h2>
        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search entries"
            aria-label="Search entries"
            className="h-9 pl-8"
          />
        </div>
        {tags.length > 0 && (
          <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Filter by tag" className={selectClass}>
            <option value="">All tags</option>
            {tags.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        )}
        {siteLabels.length > 0 && (
          <select value={site} onChange={(e) => setSite(e.target.value)} aria-label="Filter by site" className={selectClass}>
            <option value="">All sites</option>
            {siteLabels.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        )}
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-3 text-sm text-muted-foreground">
          {entries.length === 0 ? (
            <>
              No entries yet. Write your first one above, or import what you already have.
              {onStartFromShift && (
                <>
                  {" "}
                  <button type="button" className="link font-medium" onClick={onStartFromShift}>
                    Start from a shift you logged
                  </button>
                </>
              )}
            </>
          ) : (
            "No entries match. Clear the search or filters."
          )}
        </p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
          {filtered.map((e) => (
            <JournalEntryRow
              key={e.id}
              entry={e}
              sites={sites}
              meaningfulOthers={Math.min(MAX_MEANINGFUL, meaningful - (e.is_most_meaningful ? 1 : 0))}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
