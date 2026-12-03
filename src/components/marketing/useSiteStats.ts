import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Live, public counts for marketing pages. Every value is null until known: callers
 * hide a stat rather than show a made-up number.
 *
 * Students: the anon role cannot count `profiles` (RLS). Flip STUDENT_COUNT_RPC to true
 * once a SECURITY DEFINER `get_public_site_stats()` returning `{ students: bigint }`
 * is deployed (see the landing agent's report).
 */
export const STUDENT_COUNT_RPC = false;

export interface SiteStats {
  opportunities: number | null;
  hospitals: number | null;
  clinics: number | null;
  students: number | null;
}

const EMPTY: SiteStats = { opportunities: null, hospitals: null, clinics: null, students: null };
const CACHE_KEY = "ch_site_stats_v1";
const TTL_MS = 60 * 60 * 1000;

function readCache(): SiteStats | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const { ts, stats } = JSON.parse(raw) as { ts: number; stats: SiteStats };
    return Date.now() - ts < TTL_MS ? stats : null;
  } catch {
    return null;
  }
}

function writeCache(stats: SiteStats) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), stats }));
  } catch {
    /* storage unavailable */
  }
}

const positive = (n: number | null | undefined) => (typeof n === "number" && n > 0 ? n : null);

async function fetchStats(): Promise<SiteStats> {
  const head = { count: "exact" as const, head: true };
  // Count what Explore shows: the view's `suppressed` flag hides places that are not listed (migration 20261220000300).
  // Before that migration is applied the column is missing and the query errors, so fall back to the plain table.
  const counts = (suppressedOnly: boolean) =>
    Promise.all(
      [undefined, "hospital", "clinic"].map((type) => {
        let q = suppressedOnly
          ? supabase.from("opportunities_with_ratings").select("id", head).eq("suppressed", false)
          : supabase.from("opportunities").select("id", head);
        if (type) q = q.eq("type", type);
        return q;
      }),
    );
  let [all, hospitals, clinics] = await counts(true);
  if (all.error || hospitals.error || clinics.error) [all, hospitals, clinics] = await counts(false);
  let students: number | null = null;
  if (STUDENT_COUNT_RPC) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (supabase.rpc as any)("get_public_site_stats");
    students = positive((data as { students?: number } | null)?.students ?? null);
  }
  return {
    opportunities: positive(all.count),
    hospitals: positive(hospitals.count),
    clinics: positive(clinics.count),
    students,
  };
}

let inflight: Promise<SiteStats> | null = null;

export function useSiteStats(): SiteStats & { ready: boolean } {
  const [stats, setStats] = useState<SiteStats>(() => readCache() ?? EMPTY);
  const [ready, setReady] = useState(() => readCache() !== null);

  useEffect(() => {
    if (readCache()) return;
    let alive = true;
    inflight ??= fetchStats().finally(() => {
      inflight = null;
    });
    inflight
      .then((s) => {
        if (s.opportunities) writeCache(s);
        if (alive) setStats(s);
      })
      .catch(() => {
        /* keep nulls: stats stay hidden */
      })
      .finally(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  return { ...stats, ready };
}

/** 9,516 → "9,500+"; 1,071 → "1,000+"; small numbers are shown exactly. */
export function roundedPlus(n: number): string {
  if (n < 100) return n.toLocaleString("en-US");
  const step = n >= 5000 ? 500 : n >= 1000 ? 100 : 50;
  return `${(Math.floor(n / step) * step).toLocaleString("en-US")}+`;
}
