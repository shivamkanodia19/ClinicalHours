// GENERATED COPY of crawler/src/scheduler.ts by scripts/sync-check-listing.mjs. Do not edit; change the crawler file and re-run the script.
// Tier assignment and next_check_at. Pure; all times are day-aligned (00:00 UTC) so the daily 07:15 UTC run picks them up.
import type { AppStatus, ProgramKind } from "./types.ts";

export const DAY_MS = 86_400_000;

export interface TierInput {
  page_kind: ProgramKind | null;
  raw_status: AppStatus;
  opens_on: string | null;
  closes_on: string | null;
  partner_linked: boolean;
  last_changed_at: Date | null;
  created_at: Date | null;
  blocked: boolean;
  not_found: boolean;       // page found nothing / 404 / robots-disallowed
  /** Saved by a student or currently showing a positive status: never drops to the monthly tier just for being unchanged. */
  priority?: boolean;
}

const dayNum = (d: Date) => Math.floor(d.getTime() / DAY_MS);
const isoDay = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
export const startOfDay = (d: Date) => new Date(dayNum(d) * DAY_MS);

/** 1 = daily, 2 = twice weekly, 3 = weekly (7 shards), 4 = monthly. */
export function computeTier(p: TierInput, now: Date): 1 | 2 | 3 | 4 {
  const today = dayNum(now);
  if (p.partner_linked) return 1;
  if (p.raw_status === "opening_soon" && p.opens_on && isoDay(p.opens_on) - today <= 21) return 1;
  if (p.raw_status === "accepting" && p.closes_on && isoDay(p.closes_on) - today <= 14 && isoDay(p.closes_on) >= today) return 1;
  if (p.blocked || p.not_found) return 4;
  const since = p.last_changed_at ?? p.created_at;
  if (since && today - dayNum(since) >= 84 && !p.priority) return 4;
  if (p.page_kind === "student_volunteer" || p.page_kind === "teen_volunteer" || p.page_kind === "shadowing") return 2;
  return 3;
}

export const shardOf = (pageId: number): number => ((pageId % 7) + 7) % 7;

export function nextCheckAt(tier: 1 | 2 | 3 | 4, pageId: number, now: Date): Date {
  const today = dayNum(now);
  switch (tier) {
    case 1: return new Date((today + 1) * DAY_MS);
    case 2: return new Date((today + (pageId % 2 === 0 ? 3 : 4)) * DAY_MS);   // Mon/Thu-style cadence
    case 3: {
      // latest day <= today+7 whose epoch-day % 7 equals the page's shard: always 1..7 days ahead
      const target = today + 7;
      const back = (((target - shardOf(pageId)) % 7) + 7) % 7;
      return new Date((target - back) * DAY_MS);
    }
    case 4: return new Date((today + 30) * DAY_MS);
  }
}

/** Failure backoff for pages whose fetch errored: 1,2,4,8... days, capped at 30. */
export function errorBackoff(consecutiveFailures: number, now: Date): Date {
  const days = Math.min(2 ** Math.max(0, consecutiveFailures - 1), 30);
  return new Date((dayNum(now) + days) * DAY_MS);
}
