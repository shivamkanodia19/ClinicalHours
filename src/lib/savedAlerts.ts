/**
 * "Tell me when it opens": everything the app reads or writes for saved-place alerts lives here
 * (saved_opportunities.notify_on_open and the saved_status_events table from migration 20261213000100).
 * Apply that migration before this ships. Until then reads fall back to "alerts on, no events" and writes fail with a toast.
 */
import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { logger } from "@/lib/logger";
import { displayName } from "@/components/opportunities/opportunityUtils";
import { formatShortDate } from "@/lib/tracker/rows";

// ---------------------------------------------------------------- pure logic

export type DirStatusName = "accepting" | "opening_soon" | "rolling" | "closed" | "unknown";

const RANK: Record<string, number> = { accepting: 2, rolling: 2, opening_soon: 1 };

/** Mirrors public.saved_status_transition(): "opened" = moved up the ladder, "closed" = an open place closed, "first_check" = first read of an unknown place (not mailed). */
export function savedTransition(from: string | null | undefined, to: string): "opened" | "closed" | "first_check" | null {
  const f = RANK[from ?? ""] ?? 0;
  const t = RANK[to] ?? 0;
  if (t === 2 && f === 0 && (from ?? "unknown") === "unknown") return "first_check";   // first read of a place we had no status for: nothing changed
  if (t > 0 && t > f) return "opened";
  if (to === "closed" && f > 0) return "closed";
  return null;
}

/** Accepting or rolling: a student can apply today. */
export const isOpenNow = (status: string | null | undefined) => status === "accepting" || status === "rolling";

export interface AlertLabel {
  /** What the control says. */
  text: string;
  /** Second line: where the alert will show up. */
  detail: string | null;
  /** Show a bell button (false when the place is already open, or the student turned it off and sees the off label). */
  bell: boolean;
}

// ---- One wording source for every bell / alert promise (toast, sign-up dialog, bell, tooltip, tracker). ----
/** Where the alert shows up while email sending is paused. */
export const ALERT_WHERE_PAUSED = "We'll show on your dashboard when this place opens.";
/** The honest second half while email is paused. */
export const ALERT_EMAIL_SOON = "Email alerts are coming soon.";
/** The same words once email is live. */
export const ALERT_WHERE_EMAIL = "We'll tell you by email and on your dashboard when this place opens.";

/** The whole promise: one sentence about where it shows up, plus the email note while sending is paused. */
export function alertPromise(emailConfigured: boolean): string {
  return emailConfigured ? ALERT_WHERE_EMAIL : `${ALERT_WHERE_PAUSED} ${ALERT_EMAIL_SOON}`;
}

/** Sign-up dialog title for "Tell me when this opens" (the visitor has no account yet). */
export function signUpAlertHeading(emailConfigured: boolean): string {
  return emailConfigured
    ? "Create a free account and we'll tell you by email and on your dashboard when this place opens."
    : `Create a free account and we'll show on your dashboard when this place opens. ${ALERT_EMAIL_SOON}`;
}

/** Open now: only a place whose own page says so is "Accepting now"; a health-system page says it about the system. */
export const ACCEPTING_NOW = "Accepting now";
export const SYSTEM_ACCEPTING = "Their health system is taking applications";
export const TAKING_APPLICATIONS = "Taking applications";

/**
 * The status-aware label for one saved place.
 *  - already open: no bell. "Accepting now" only when the status is facility-specific; "Their health system is taking applications"
 *    for a system-wide status; plain "Taking applications" when the scope is not known.
 *  - closed, unknown, opening soon: bell; on = the alert promise, off = "Tell me when it opens"
 * `emailConfigured` decides the second line, so we never promise email while sending is off.
 */
export function alertLabel(status: string | null | undefined, notifyOn: boolean, emailConfigured: boolean, scope?: string | null): AlertLabel {
  if (isOpenNow(status)) {
    const text = scope === "facility" ? ACCEPTING_NOW : scope === "system_wide" ? SYSTEM_ACCEPTING : TAKING_APPLICATIONS;
    return { text, detail: null, bell: false };
  }
  if (!notifyOn) return { text: "Tell me when it opens", detail: null, bell: true };
  return emailConfigured
    ? { text: "We'll tell you when this place opens", detail: "By email and on your dashboard.", bell: true }
    : { text: ALERT_WHERE_PAUSED.replace(/\.$/, ""), detail: ALERT_EMAIL_SOON, bell: true };
}

/** A saved place with no crawled page: no alert can ever fire for it, so say so instead of showing a bell. */
export const CANNOT_CHECK = "We can't check this place automatically yet.";

/** Kept for callers that show only the second line. */
export const DASHBOARD_ONLY_LINE = ALERT_EMAIL_SOON;
export const SAVE_TOAST_OPEN = { title: "Saved to your tracker", description: "Find it on your dashboard." };
export const SAVE_TOAST_NOT_OPEN = { title: "Saved", description: alertPromise(false) };
const SAVE_TOAST_NOT_OPEN_EMAIL = { title: "Saved", description: alertPromise(true) };

/** Save toast: promise an alert only for a place that is not open right now, and email only when sending is on. */
export function saveToastFor(status: string | null | undefined, emailConfigured = false): { title: string; description: string } {
  if (isOpenNow(status)) return SAVE_TOAST_OPEN;
  return emailConfigured ? SAVE_TOAST_NOT_OPEN_EMAIL : SAVE_TOAST_NOT_OPEN;
}

export interface SavedEvent {
  id: string;
  opportunityId: string;
  fromStatus: string | null;
  toStatus: string;
  opensOn: string | null;
  checkedOn: string;
  createdAt: string;
  seenAt: string | null;
  name: string;
  slug: string | null;
}

/** "Mercy Hospital started taking applications. Checked Dec 2." */
export function eventMessage(e: Pick<SavedEvent, "name" | "toStatus" | "opensOn" | "checkedOn">): string {
  const name = displayName(e.name) || "A place you saved";
  const checked = e.checkedOn ? ` Checked ${formatShortDate(e.checkedOn)}.` : "";
  if (e.toStatus === "closed") return `${name} stopped taking applications.${checked}`;
  if (e.toStatus === "opening_soon") return `${name} is opening soon${e.opensOn ? `, around ${formatShortDate(e.opensOn)}` : ""}.${checked}`;
  return `${name} started taking applications.${checked}`;
}

export const eventLinkLabel = (e: Pick<SavedEvent, "toStatus">) => (e.toStatus === "closed" ? "See the listing" : "See how to apply");

export const unseen = (events: SavedEvent[]) => events.filter((e) => !e.seenAt);

/** Newest first. */
export const sortEvents = (events: SavedEvent[]) => [...events].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

// ---------------------------------------------------------------- data

interface EventRowRaw {
  id: string;
  opportunity_id: string;
  from_status: string | null;
  to_status: string;
  opens_on: string | null;
  checked_on: string;
  created_at: string;
  seen_at: string | null;
  opportunities: { name?: string; slug?: string | null } | Array<{ name?: string; slug?: string | null }> | null;
}

export function parseEvent(r: EventRowRaw): SavedEvent {
  const opp = Array.isArray(r.opportunities) ? r.opportunities[0] : r.opportunities;
  const slug = typeof opp?.slug === "string" && /^[a-z0-9-]{3,120}$/.test(opp.slug) ? opp.slug : null;
  return {
    id: r.id,
    opportunityId: r.opportunity_id,
    fromStatus: r.from_status,
    toStatus: r.to_status,
    opensOn: r.opens_on,
    checkedOn: r.checked_on,
    createdAt: r.created_at,
    seenAt: r.seen_at,
    name: typeof opp?.name === "string" ? opp.name : "",
    slug,
  };
}

export const alertFlagsKey = (userId: string | undefined) => ["saved-alerts", "flags", userId] as const;
export const savedEventsKey = (userId: string | undefined) => ["saved-alerts", "events", userId] as const;

/** Per-place bell: opportunity_id -> notify_on_open. A missing id means on, the default; a failed read is `loadError`, not "on". */
export function useAlertFlags() {
  const { user, isGuest } = useAuth();
  const qc = useQueryClient();
  const userId = user?.id;
  const enabled = !!userId && !isGuest;
  const q = useQuery({
    queryKey: alertFlagsKey(userId),
    enabled,
    staleTime: 60_000,
    retry: 1,
    queryFn: async (): Promise<Record<string, boolean>> => {
      const { data, error } = await supabase.from("saved_opportunities").select("opportunity_id, notify_on_open").eq("user_id", userId!);
      if (error) {
        // Throw, so a failed read is not cached as "every bell is on".
        logger.warn("saved alert flags unavailable", error);
        throw new Error(error.message);
      }
      return Object.fromEntries((data ?? []).map((r) => [r.opportunity_id, r.notify_on_open !== false]));
    },
  });
  const flags = q.data;

  const isOn = useCallback((opportunityId: string | null | undefined) => (opportunityId ? flags?.[opportunityId] !== false : true), [flags]);

  const setOn = useCallback(
    async (opportunityId: string, on: boolean): Promise<boolean> => {
      if (!userId) return false;
      const prev = qc.getQueryData<Record<string, boolean>>(alertFlagsKey(userId)) ?? {};
      qc.setQueryData(alertFlagsKey(userId), { ...prev, [opportunityId]: on });
      const { error } = await supabase
        .from("saved_opportunities")
        .update({ notify_on_open: on })
        .eq("user_id", userId)
        .eq("opportunity_id", opportunityId);
      if (error) {
        qc.setQueryData(alertFlagsKey(userId), prev);
        logger.error("saved alert switch failed", error);
        toast.error("Couldn't save that. Try again.");
        return false;
      }
      return true;
    },
    [qc, userId],
  );

  // loadError: the flags could not be read and none are cached, so the bell state is unknown (show no bell).
  return { isOn, setOn, enabled, isLoading: enabled && q.isLoading, loadError: enabled && q.isError && !flags };
}

/**
 * Ids of the student's saved places that were never crawled (no page to read), from public.my_uncheckable_saved_ids().
 * A failed or missing read gives an empty set, so the line only ever shows when we know it is true.
 */
export function useUncheckableSaved(): Set<string> {
  const { user, isGuest } = useAuth();
  const userId = user?.id;
  const q = useQuery({
    queryKey: ["saved-alerts", "uncheckable", userId],
    enabled: !!userId && !isGuest,
    staleTime: 5 * 60_000,
    retry: 0,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase.rpc("my_uncheckable_saved_ids" as never);
      if (error) {
        logger.warn("uncheckable saved places unavailable", error);
        return [];
      }
      return (data ?? []) as unknown as string[];
    },
  });
  return useMemo(() => new Set(q.data ?? []), [q.data]);
}

/** The student's saved-place events (newest first). Empty when signed out or the table is not there yet. */
export function useSavedEvents() {
  const { user, isGuest } = useAuth();
  const qc = useQueryClient();
  const userId = user?.id;
  const enabled = !!userId && !isGuest;
  const q = useQuery({
    queryKey: savedEventsKey(userId),
    enabled,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<SavedEvent[]> => {
      const { data, error } = await supabase
        .from("saved_status_events")
        .select("id, opportunity_id, from_status, to_status, opens_on, checked_on, created_at, seen_at, opportunities (name, slug)")
        .eq("user_id", userId!)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) {
        logger.warn("saved events unavailable", error);
        return [];
      }
      return sortEvents((data as unknown as EventRowRaw[]).map(parseEvent));
    },
  });
  const events = useMemo(() => q.data ?? [], [q.data]);

  /** Marks events seen. The cached list is updated in place, so the nav dot clears while a card can keep showing them. */
  const markSeen = useCallback(
    async (ids: string[]) => {
      if (!userId || ids.length === 0) return;
      const now = new Date().toISOString();
      qc.setQueryData<SavedEvent[]>(savedEventsKey(userId), (list) => list?.map((e) => (ids.includes(e.id) ? { ...e, seenAt: e.seenAt ?? now } : e)));
      const { error } = await supabase.from("saved_status_events").update({ seen_at: now }).eq("user_id", userId).is("seen_at", null).in("id", ids);
      if (error) logger.warn("couldn't mark saved events seen", error);
    },
    [qc, userId],
  );

  return { events, isLoading: enabled && q.isLoading, ready: enabled && q.isSuccess, markSeen };
}

/** Number of unseen changes, for the dot on the Tracker nav item. */
export function useUnseenEventCount(): number {
  const { events } = useSavedEvents();
  return unseen(events).length;
}

/**
 * Right after a save: the toast to show. Looks the place up once (slug, then the same directory RPC the tracker uses);
 * any failure or a slow answer gives the plain toast, so saving never waits on this for more than a moment.
 */
export async function saveToastForOpportunity(opportunityId: string, emailConfigured = false, timeoutMs = 1200): Promise<{ title: string; description: string }> {
  const lookup = (async () => {
    const { data: opp } = await supabase.from("opportunities").select("slug").eq("id", opportunityId).maybeSingle();
    const slug = opp?.slug;
    if (!slug || !/^[a-z0-9-]{3,120}$/.test(slug)) return SAVE_TOAST_OPEN;
    const { data } = await supabase.rpc("tracker_directory_status", { p_slugs: [slug] });
    const root = (data as Record<string, { opportunity?: { application?: { status?: string } } } | null> | null)?.[slug];
    return saveToastFor(root?.opportunity?.application?.status, emailConfigured);
  })().catch(() => SAVE_TOAST_OPEN);
  const timeout = new Promise<typeof SAVE_TOAST_OPEN>((resolve) => setTimeout(() => resolve(SAVE_TOAST_OPEN), timeoutMs));
  return Promise.race([lookup, timeout]);
}
