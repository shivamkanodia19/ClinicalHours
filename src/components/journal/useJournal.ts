import { useCallback, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { trackFeature } from "@/lib/tracking";
import { normalizeDraft } from "@/lib/journal/parse";
import { editOutcome } from "@/lib/hoursEditConflict";
import { MAX_MEANINGFUL, type JournalDraft, type JournalEntry, type JournalSource } from "@/lib/journal/types";

const ENTRY_COLUMNS =
  "id, entry_date, title, body, experience_label, opportunity_id, tracker_item_id, hours, tags, is_most_meaningful, source, created_at, updated_at";

/** A list row. updated_at is the guard stamp for two-tab edit safety. */
export type JournalRow = JournalEntry & { updated_at?: string };

const PAGE_SIZE = 1000;
const MAX_PAGES = 20;

/** Reads pages until a short one. PostgREST caps a response at 1000 rows, so one big limit silently drops the rest. */
export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => Promise<T[]>,
  pageSize = PAGE_SIZE,
  maxPages = MAX_PAGES,
): Promise<T[]> {
  const all: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const rows = await fetchPage(page * pageSize, page * pageSize + pageSize - 1);
    all.push(...rows);
    if (rows.length < pageSize) break;
  }
  return all;
}

/** An update that matched no row. `latest` is the row as it is now (null when it was deleted). */
export class JournalConflictError extends Error {
  constructor(
    public kind: "deleted" | "changed_elsewhere",
    public latest: JournalRow | null,
  ) {
    super(kind === "deleted" ? "This entry was deleted in another tab or device." : "This entry was changed in another tab or device.");
  }
}

/** Fields the UI can write for one entry. */
export interface JournalInput {
  entry_date: string;
  title: string;
  body: string;
  experience_label: string | null;
  opportunity_id: string | null;
  tracker_item_id: string | null;
  hours: number | null;
  tags: string[];
  is_most_meaningful: boolean;
}

export function emptyInput(entry_date: string): JournalInput {
  return {
    entry_date,
    title: "",
    body: "",
    experience_label: null,
    opportunity_id: null,
    tracker_item_id: null,
    hours: null,
    tags: [],
    is_most_meaningful: false,
  };
}

function clean(input: JournalInput) {
  const d = normalizeDraft({
    entry_date: input.entry_date,
    title: input.title,
    body: input.body,
    experience_label: input.experience_label,
    hours: input.hours,
    tags: input.tags,
  });
  return {
    entry_date: d.entry_date,
    title: d.title || null,
    body: d.body,
    experience_label: d.experience_label,
    hours: d.hours,
    tags: d.tags,
    opportunity_id: input.opportunity_id,
    tracker_item_id: input.tracker_item_id,
    is_most_meaningful: input.is_most_meaningful,
  };
}

export function journalKey(userId: string | undefined, part: string) {
  return ["journal", userId ?? "none", part] as const;
}

export function useJournalUser() {
  const { user, isGuest, isReady } = useAuth();
  return { userId: user && !isGuest ? user.id : undefined, isGuest: isGuest || !user, isReady };
}

/** Entry count and last entry date; shared by the dashboard quick card and next-step logic. */
export function useJournalSummary() {
  const { userId } = useJournalUser();
  return useQuery({
    queryKey: journalKey(userId, "summary"),
    enabled: !!userId,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, count, error } = await supabase
        .from("journal_entries")
        .select("entry_date", { count: "exact" })
        .eq("user_id", userId!)
        .order("entry_date", { ascending: false })
        .limit(1);
      if (error) throw error;
      return { count: count ?? 0, last: data?.[0]?.entry_date ?? null };
    },
  });
}

export function useJournalEntries() {
  const { userId } = useJournalUser();
  return useQuery({
    queryKey: journalKey(userId, "entries"),
    enabled: !!userId,
    queryFn: async (): Promise<JournalEntry[]> =>
      fetchAllPages(async (from, to) => {
        const { data, error } = await supabase
          .from("journal_entries")
          .select(ENTRY_COLUMNS)
          .eq("user_id", userId!)
          .order("entry_date", { ascending: false })
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to);
        if (error) throw error;
        return (data ?? []) as JournalRow[];
      }),
  });
}

export interface SiteOption {
  label: string;
  opportunity_id: string | null;
  tracker_item_id: string | null;
}

/** Sites a student can link an entry to: saved ClinicalHours sites and their own tracker rows. */
export function useJournalSites() {
  const { userId } = useJournalUser();
  return useQuery({
    queryKey: journalKey(userId, "sites"),
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async (): Promise<SiteOption[]> => {
      const [saved, tracker] = await Promise.all([
        supabase
          .from("saved_opportunities")
          .select("opportunity_id, opportunities (name)")
          .eq("user_id", userId!)
          .limit(200),
        supabase.from("tracker_items").select("id, organization_name").eq("user_id", userId!).limit(200),
      ]);
      const out: SiteOption[] = [];
      for (const row of (saved.data ?? []) as unknown as {
        opportunity_id: string;
        opportunities: { name: string } | { name: string }[] | null;
      }[]) {
        const opp = Array.isArray(row.opportunities) ? row.opportunities[0] : row.opportunities;
        if (opp?.name) out.push({ label: opp.name, opportunity_id: row.opportunity_id, tracker_item_id: null });
      }
      for (const row of tracker.data ?? []) {
        if (row.organization_name) out.push({ label: row.organization_name, opportunity_id: null, tracker_item_id: row.id });
      }
      const seen = new Set<string>();
      return out.filter((o) => {
        const k = o.label.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    },
  });
}

export interface HoursLogMoment {
  id: string;
  entry_date: string;
  /** The session note; "" when the session has none. */
  moment: string;
  site: string | null;
  hours: number | null;
}

/** Recent sessions from the hours log, with the note (experience_entries.moment) when there is one. Read-only here. */
export function useHoursLogMoments() {
  const { userId } = useJournalUser();
  return useQuery({
    queryKey: journalKey(userId, "moments"),
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async (): Promise<HoursLogMoment[]> => {
      const { data, error } = await supabase
        .from("experience_entries")
        .select("id, entry_date, moment, hours, custom_organization_name, opportunities:opportunity_id (name)")
        .eq("user_id", userId!)
        .order("entry_date", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? [])
        .map((r) => {
          const opp = r.opportunities as { name?: string } | { name?: string }[] | null;
          const name = Array.isArray(opp) ? opp[0]?.name : opp?.name;
          return {
            id: r.id,
            entry_date: r.entry_date,
            moment: (r.moment ?? "").trim(),
            hours: r.hours != null && Number.isFinite(Number(r.hours)) ? Number(r.hours) : null,
            site: name || (r as { custom_organization_name?: string | null }).custom_organization_name || null,
          };
        });
    },
  });
}

/** Mutations with optimistic updates; failures revert and toast. */
/** Thrown by bulkInsert when a chunk fails; `inserted` rows from earlier chunks are already saved. */
export class PartialInsertError extends Error {
  constructor(
    public readonly inserted: number,
    message: string,
  ) {
    super(message);
    this.name = "PartialInsertError";
  }
}

export function useJournalMutations() {
  const { userId } = useJournalUser();
  const qc = useQueryClient();
  const { toast } = useToast();
  const key = journalKey(userId, "entries");

  const fail = useCallback(
    (title: string) => toast({ title, description: "Your change was not saved. Try again.", variant: "destructive" }),
    [toast],
  );
  const refreshSummary = useCallback(() => {
    void qc.invalidateQueries({ queryKey: journalKey(userId, "summary") });
  }, [qc, userId]);

  const create = useMutation({
    mutationFn: async ({ input, source = "web" }: { input: JournalInput; source?: JournalSource }) => {
      const { data, error } = await supabase
        .from("journal_entries")
        .insert({ ...clean(input), user_id: userId!, source })
        .select(ENTRY_COLUMNS)
        .single();
      if (error) throw error;
      return data as JournalEntry;
    },
    onMutate: async ({ input }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<JournalEntry[]>(key);
      const c = clean(input);
      const temp: JournalEntry = { id: `tmp-${Date.now()}`, ...c };
      qc.setQueryData<JournalEntry[]>(key, [temp, ...(prev ?? [])]);
      return { prev, tempId: temp.id };
    },
    onError: (_e, _v, ctx) => {
      if (ctx) qc.setQueryData(key, ctx.prev);
      fail("Couldn't save the entry");
    },
    onSuccess: (row, _v, ctx) => {
      qc.setQueryData<JournalEntry[]>(key, (cur) => (cur ?? []).map((e) => (e.id === ctx?.tempId ? row : e)));
      trackFeature("journal", "entry_created", {
        chars: row.body.length,
        has_title: !!row.title,
        has_site: !!(row.opportunity_id || row.tracker_item_id || row.experience_label),
        tag_count: row.tags.length,
        most_meaningful: row.is_most_meaningful,
      });
      refreshSummary();
    },
  });

  const update = useMutation({
    mutationFn: async ({ id, input, expectedUpdatedAt }: { id: string; input: JournalInput; expectedUpdatedAt?: string | null }) => {
      // Guard on the updated_at the edit started from, so an older save cannot overwrite a newer one.
      const stamp = expectedUpdatedAt ?? qc.getQueryData<JournalRow[]>(key)?.find((e) => e.id === id)?.updated_at ?? null;
      let q = supabase.from("journal_entries").update(clean(input)).eq("id", id).eq("user_id", userId!);
      if (stamp) q = q.eq("updated_at", stamp);
      const { data, error } = await q.select("id, updated_at");
      if (error) throw error;
      if (data && data.length > 0) return { id, updated_at: data[0].updated_at as string };
      const { data: row, error: readErr } = await supabase
        .from("journal_entries")
        .select(ENTRY_COLUMNS)
        .eq("id", id)
        .eq("user_id", userId!)
        .maybeSingle();
      if (readErr) throw readErr;
      const outcome = editOutcome(0, !!stamp, !!row);
      throw new JournalConflictError(outcome === "deleted" ? "deleted" : "changed_elsewhere", (row as JournalRow | null) ?? null);
    },
    onMutate: async ({ id, input }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<JournalEntry[]>(key);
      const c = clean(input);
      qc.setQueryData<JournalEntry[]>(key, (cur) => (cur ?? []).map((e) => (e.id === id ? { ...e, ...c } : e)));
      return { prev };
    },
    onError: (e, { id }, ctx) => {
      if (ctx) qc.setQueryData(key, ctx.prev);
      if (e instanceof JournalConflictError) {
        // The editor keeps the typed text. A changed row is offered for reload by the entry row.
        if (e.kind === "deleted") {
          qc.setQueryData<JournalEntry[]>(key, (cur) => (cur ?? []).filter((x) => x.id !== id));
          toast({ title: e.message, variant: "destructive" });
        }
        return;
      }
      fail("Couldn't update the entry");
    },
    onSuccess: ({ id, updated_at }, { input }) => {
      qc.setQueryData<JournalRow[]>(key, (cur) => (cur ?? []).map((e) => (e.id === id ? { ...e, updated_at } : e)));
      trackFeature("journal", "entry_updated", { chars: input.body.length, most_meaningful: input.is_most_meaningful });
      refreshSummary();
    },
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("journal_entries").delete().eq("id", id).eq("user_id", userId!);
      if (error) throw error;
      return id;
    },
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<JournalEntry[]>(key);
      qc.setQueryData<JournalEntry[]>(key, (cur) => (cur ?? []).filter((e) => e.id !== id));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx) qc.setQueryData(key, ctx.prev);
      fail("Couldn't delete the entry");
    },
    onSuccess: () => {
      trackFeature("journal", "entry_deleted");
      refreshSummary();
    },
  });

  const bulkInsert = useCallback(
    async (drafts: JournalDraft[], source: JournalSource): Promise<number> => {
      if (!userId) throw new Error("Not signed in");
      let inserted = 0;
      // Imports of our own exports can carry Most Meaningful flags; keep the AMCAS limit.
      let meaningfulLeft = 0;
      if (drafts.some((d) => d.is_most_meaningful)) {
        const { count } = await supabase
          .from("journal_entries")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .eq("is_most_meaningful", true);
        meaningfulLeft = Math.max(0, MAX_MEANINGFUL - (count ?? MAX_MEANINGFUL));
      }
      for (let i = 0; i < drafts.length; i += 100) {
        const chunk = drafts.slice(i, i + 100).map((d) => {
          const n = normalizeDraft(d);
          const meaningful = !!n.is_most_meaningful && meaningfulLeft > 0;
          if (meaningful) meaningfulLeft--;
          return {
            user_id: userId,
            entry_date: n.entry_date,
            title: n.title || null,
            body: n.body,
            experience_label: n.experience_label,
            hours: n.hours,
            tags: n.tags,
            is_most_meaningful: meaningful,
            source,
          };
        });
        const { error } = await supabase.from("journal_entries").insert(chunk);
        if (error) {
          void qc.invalidateQueries({ queryKey: key });
          refreshSummary();
          throw new PartialInsertError(inserted, error.message);
        }
        inserted += chunk.length;
      }
      void qc.invalidateQueries({ queryKey: key });
      refreshSummary();
      return inserted;
    },
    [userId, qc, key, refreshSummary],
  );

  return useMemo(() => ({ create, update, remove, bulkInsert }), [create, update, remove, bulkInsert]);
}
