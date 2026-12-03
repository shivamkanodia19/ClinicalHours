import { useMemo, useState } from "react";
import { usePath } from "@/components/profile/usePath";
import { applicationSystem } from "@/lib/path";
import { Link } from "react-router-dom";
import { PageShell, PageHeader, ListSkeleton } from "@/components/layout";
import { HoursLogMoments } from "@/components/journal/HoursLogMoments";
import { JournalComposer, type StartFromShift } from "@/components/journal/JournalComposer";
import { JournalExportMenu } from "@/components/journal/JournalExportMenu";
import { JournalImportDialog } from "@/components/journal/JournalImportDialog";
import { JournalList } from "@/components/journal/JournalList";
import {
  useHoursLogMoments,
  useJournalEntries,
  useJournalSites,
  useJournalUser,
} from "@/components/journal/useJournal";

export default function Journal() {
  const appName = applicationSystem(usePath()).name;
  const { userId, isGuest, isReady } = useJournalUser();
  const entriesQuery = useJournalEntries();
  const sitesQuery = useJournalSites();
  const momentsQuery = useHoursLogMoments();

  const entries = useMemo(() => entriesQuery.data ?? [], [entriesQuery.data]);
  const sites = useMemo(() => {
    const base = sitesQuery.data ?? [];
    const known = new Set(base.map((s) => s.label.toLowerCase()));
    // Include free-text labels already used so they autocomplete too.
    const extra = [...new Set(entries.map((e) => e.experience_label).filter((s): s is string => !!s))]
      .filter((l) => !known.has(l.toLowerCase()))
      .map((label) => ({ label, opportunity_id: null, tracker_item_id: null }));
    return [...base, ...extra];
  }, [sitesQuery.data, entries]);
  const meaningfulCount = useMemo(() => entries.filter((e) => e.is_most_meaningful).length, [entries]);
  const moments = momentsQuery.data ?? [];
  const [startFrom, setStartFrom] = useState<StartFromShift | null>(null);
  const latestShift = moments[0];

  return (
    <PageShell mainClassName="max-w-4xl">
      <PageHeader
        size="app"
        className="mb-4 md:mb-5"
        title="Journal"
        description={`Write down what you see and feel as it happens. When ${appName} asks, the details are already here.`}
        actions={
          userId ? (
            <div className="flex items-center gap-2">
              <JournalImportDialog />
              <JournalExportMenu entries={entries} />
            </div>
          ) : undefined
        }
      />

      {!isReady ? (
        <ListSkeleton />
      ) : isGuest || !userId ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3 text-sm">
          <p>Sign in to keep a journal that is saved to your account, with import and export.</p>
          <Link to="/auth" className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          <JournalComposer userId={userId} sites={sites} meaningfulCount={meaningfulCount} startFrom={startFrom} />
          {entriesQuery.isLoading ? (
            <ListSkeleton />
          ) : entriesQuery.isError && !entriesQuery.data ? (
            <p role="alert" className="rounded-lg border border-border bg-surface px-3 py-3 text-sm text-destructive">
              Couldn't load your entries.{" "}
              <button type="button" className="underline" onClick={() => void entriesQuery.refetch()}>
                Try again
              </button>
            </p>
          ) : (
            <>
              {entriesQuery.isError && (
                <p role="status" className="text-sm text-muted-foreground">
                  Couldn't refresh your entries.{" "}
                  <button type="button" className="underline" onClick={() => void entriesQuery.refetch()}>
                    Try again
                  </button>
                </p>
              )}
              <JournalList
                entries={entries}
                sites={sites}
                onStartFromShift={
                  latestShift
                    ? () => setStartFrom({ key: Date.now(), site: latestShift.site, date: latestShift.entry_date, hours: latestShift.hours })
                    : undefined
                }
              />
            </>
          )}
          <HoursLogMoments moments={moments} defaultOpen={entries.length === 0} />
        </div>
      )}
    </PageShell>
  );
}
