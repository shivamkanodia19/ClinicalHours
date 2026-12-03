import { memo, useState } from "react";
import { Pencil, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatDisplayDate } from "@/lib/journal/dates";
import { overLimitBy, type JournalEntry } from "@/lib/journal/types";
import { EntryForm } from "./EntryForm";
import { JournalConflictError, useJournalMutations, type JournalInput, type JournalRow, type SiteOption } from "./useJournal";

function toInput(e: JournalEntry): JournalInput {
  return {
    entry_date: e.entry_date,
    title: e.title ?? "",
    body: e.body,
    experience_label: e.experience_label,
    opportunity_id: e.opportunity_id,
    tracker_item_id: e.tracker_item_id,
    hours: e.hours,
    tags: e.tags,
    is_most_meaningful: e.is_most_meaningful,
  };
}

interface Props {
  entry: JournalEntry;
  sites: SiteOption[];
  /** Most Meaningful entries other than this one. */
  meaningfulOthers: number;
}

function JournalEntryRowImpl({ entry, sites, meaningfulOthers }: Props) {
  const { update, remove } = useJournalMutations();
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState<JournalInput>(() => toInput(entry));
  const [confirmDelete, setConfirmDelete] = useState(false);
  // The updated_at this edit started from, and the newer row if the entry changed elsewhere.
  const [editStamp, setEditStamp] = useState<string | null>(null);
  const [changed, setChanged] = useState<JournalRow | null>(null);
  const pending = entry.id.startsWith("tmp-");
  const long = entry.body.length > 280 || entry.body.split("\n").length > 3;

  if (editing) {
    return (
      <li className="bg-surface-sunken p-3">
        {changed && (
          <p role="alert" className="mb-2 text-sm">
            This entry was changed in another tab or device. Your text is still here.{" "}
            <button
              type="button"
              className="text-primary hover:underline"
              onClick={() => {
                setDraft(toInput(changed));
                setEditStamp(changed.updated_at ?? null);
                setChanged(null);
              }}
            >
              Load the newer version
            </button>
          </p>
        )}
        <EntryForm
          value={draft}
          onChange={(p) => setDraft((d) => ({ ...d, ...p }))}
          sites={sites}
          meaningfulOthers={meaningfulOthers}
          autoFocusBody
          actions={
            <>
              <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!draft.body.trim() || overLimitBy(draft.body, draft.is_most_meaningful) > 0}
                onClick={() => {
                  // Close the editor only after a successful save; on failure the edits stay in place.
                  update.mutate(
                    { id: entry.id, input: draft, expectedUpdatedAt: editStamp },
                    {
                      onSuccess: () => setEditing(false),
                      onError: (e) => {
                        if (e instanceof JournalConflictError && e.kind === "changed_elsewhere") setChanged(e.latest);
                      },
                    },
                  );
                }}
              >
                Save changes
              </Button>
            </>
          }
        />
      </li>
    );
  }

  return (
    <li className={pending ? "p-3 opacity-60" : "p-3"}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <time dateTime={entry.entry_date} className="text-meta tabular-nums text-muted-foreground">
              {formatDisplayDate(entry.entry_date)}
            </time>
            {entry.title && <h3 className="text-sm font-semibold">{entry.title}</h3>}
            {entry.is_most_meaningful && (
              <span className="inline-flex items-center gap-1 text-meta font-medium text-foreground">
                <Star className="h-3.5 w-3.5 fill-current" aria-hidden /> Most Meaningful
              </span>
            )}
          </div>
          <p className={`mt-1 whitespace-pre-wrap text-sm ${expanded ? "" : "line-clamp-3"}`}>{entry.body}</p>
          {long && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="mt-0.5 text-meta text-primary hover:underline"
              aria-expanded={expanded}
            >
              {expanded ? "Show less" : "Show more"}
            </button>
          )}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted-foreground">
            {entry.experience_label && <span>{entry.experience_label}</span>}
            {entry.hours != null && <span className="tabular-nums">{entry.hours} h</span>}
            <span className="tabular-nums">{entry.body.trim().length.toLocaleString()} chars</span>
            {entry.tags.map((t) => (
              <span key={t} className="rounded-full border border-border px-2 py-0.5">
                {t}
              </span>
            ))}
          </div>
        </div>
        <div className="flex shrink-0 items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 [&_svg]:size-4"
            aria-label={`Edit entry from ${formatDisplayDate(entry.entry_date)}`}
            disabled={pending}
            onClick={() => {
              setDraft(toInput(entry));
              setEditStamp((entry as JournalRow).updated_at ?? null);
              setChanged(null);
              setEditing(true);
            }}
          >
            <Pencil />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 [&_svg]:size-4"
            aria-label={`Delete entry from ${formatDisplayDate(entry.entry_date)}`}
            disabled={pending}
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 />
          </Button>
        </div>
      </div>
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this entry?</AlertDialogTitle>
            <AlertDialogDescription>
              The entry from {formatDisplayDate(entry.entry_date)} will be removed permanently. Export your journal first
              if you want a copy.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => remove.mutate(entry.id)}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}

export const JournalEntryRow = memo(JournalEntryRowImpl);
