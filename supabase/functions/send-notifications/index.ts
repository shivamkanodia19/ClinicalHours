import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { composeEmail } from "../_shared/email/compose.ts";
import { adminClient, json, loadConfig, requireCron, runJobs, type Admin, type Job } from "../_shared/email/server.ts";
import {
  batchForEmail,
  dayKey,
  digestHasContent,
  digestKey,
  firstNameOf,
  openingsKey,
  reminderKey,
  savedAlertKey,
  splitDue,
  stateCode,
  type DueItem,
  type SavedEvent,
} from "../_shared/email/policy.ts";
import { openingsEmail, reminderEmail, savedAlertEmail, weeklyDigest, type OpeningPlace } from "../_shared/email/templates.ts";

/**
 * Cron-secret-guarded notification runner. Sends nothing without RESEND_API_KEY + EMAIL_FROM.
 *
 *   POST { mode?: "auto" | "daily" | "weekly" | "saved_alerts", dry_run?: true }
 *     daily   follow-up and deadline reminders (one email per person per day)
 *     saved_alerts  "a place you saved opened": one email per student for all their unmailed events (also part of auto)
 *     weekly  weekly digest + new-openings alerts (one per person per ISO week)
 *     auto    daily always; weekly too when today (UTC) is Monday  [default]
 *
 * Everyone is deduped through public.email_log, so running twice (or twice a day) never double-sends.
 * Audience comes from public.email_audience_page / email_pending (verified, non-internal, preference on).
 *
 * Schedule (NOT scheduled yet; add after the first real test), 14:00 UTC daily, with pg_cron + pg_net:
 *   select cron.schedule('send-notifications-daily', '0 14 * * *', $$
 *     select net.http_post(
 *       url := 'https://txtzthvqbmcfciujrbpk.supabase.co/functions/v1/send-notifications',
 *       headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>', 'Content-Type', 'application/json'),
 *       body := '{"mode":"auto"}'::jsonb) $$);
 */

const PAGE = 1000;

interface Pending {
  user_id: string;
  email: string;
  full_name: string | null;
  city: string | null;
  state: string | null;
}

const ymd = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : "");

async function pendingUsers(admin: Admin, kind: string, key: string): Promise<Map<string, Pending & { token: string }>> {
  const { data, error } = await admin.rpc("email_audience_page", { p_kind: kind, p_dedupe_key: key, p_limit: PAGE });
  if (error) throw new Error(`audience(${kind}) failed: ${error.message}`);
  return new Map(((data ?? []) as Array<Pending & { token: string }>).map((r) => [r.user_id, r]));
}

/** Follow-ups and deadlines that could matter today, from saved places and the student's own tracker rows. */
async function loadDue(admin: Admin, today: string, widest: number) {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - widest * 86_400_000).toISOString();
  const until = new Date(Date.parse(`${today}T00:00:00Z`) + 4 * 86_400_000).toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();
  const followUps = new Map<string, DueItem[]>();
  const deadlines = new Map<string, DueItem[]>();
  const add = (m: Map<string, DueItem[]>, uid: string, item: DueItem) => {
    const list = m.get(uid) ?? [];
    list.push(item);
    m.set(uid, list);
  };

  const [savedFollow, savedDead, ownFollow, ownDead] = await Promise.all([
    admin.from("saved_opportunities").select("id, user_id, status, reminder_date, opportunities(name)").gte("reminder_date", from).lte("reminder_date", nowIso).limit(5000),
    admin.from("saved_opportunities").select("id, user_id, status, deadline, opportunities(name)").gte("deadline", today).lte("deadline", until).limit(5000),
    admin.from("tracker_items").select("id, user_id, status, follow_up_on, organization_name").gte("follow_up_on", ymd(from)).lte("follow_up_on", today).limit(5000),
    admin.from("tracker_items").select("id, user_id, status, deadline, organization_name").gte("deadline", today).lte("deadline", until).limit(5000),
  ]);
  for (const r of [savedFollow, savedDead, ownFollow, ownDead]) if (r.error) throw new Error(`due query failed: ${r.error.message}`);

  // deno-lint-ignore no-explicit-any
  const nameOf = (r: any) => r.opportunities?.name ?? r.organization_name ?? "a place you saved";
  // deno-lint-ignore no-explicit-any
  for (const r of (savedFollow.data ?? []) as any[]) add(followUps, r.user_id, { id: `s:${r.id}`, name: nameOf(r), date: ymd(r.reminder_date), status: r.status });
  // deno-lint-ignore no-explicit-any
  for (const r of (savedDead.data ?? []) as any[]) add(deadlines, r.user_id, { id: `s:${r.id}`, name: nameOf(r), date: ymd(r.deadline), status: r.status });
  // deno-lint-ignore no-explicit-any
  for (const r of (ownFollow.data ?? []) as any[]) add(followUps, r.user_id, { id: `t:${r.id}`, name: nameOf(r), date: ymd(r.follow_up_on), status: r.status });
  // deno-lint-ignore no-explicit-any
  for (const r of (ownDead.data ?? []) as any[]) add(deadlines, r.user_id, { id: `t:${r.id}`, name: nameOf(r), date: ymd(r.deadline), status: r.status });
  return { followUps, deadlines };
}

async function runDaily(admin: Admin, dry: boolean) {
  const cfg = loadConfig();
  const now = new Date();
  const today = dayKey(now);
  const key = reminderKey(now);
  const due = await loadDue(admin, today, 3);
  const candidates = new Set([...due.followUps.keys(), ...due.deadlines.keys()]);
  if (candidates.size === 0) return { kind: "reminder", candidates: 0, sent: 0 };

  const users = await pendingUsers(admin, "reminder", key);
  const jobs: Job[] = [];
  for (const uid of candidates) {
    const u = users.get(uid);
    if (!u) continue;
    const split = splitDue(due.followUps.get(uid) ?? [], due.deadlines.get(uid) ?? [], today);
    if (!split.followUps.length && !split.deadlines.length) continue;
    jobs.push({
      userId: uid,
      kind: "reminder",
      dedupeKey: key,
      input: {
        to: u.email,
        token: u.token,
        template: reminderEmail(firstNameOf(u.full_name), split.followUps, split.deadlines, cfg.siteUrl),
      },
    });
  }
  if (dry) {
    const sample = jobs[0] ? composeEmail(cfg, { kind: "reminder", ...jobs[0].input, preview: true }).rendered.subject : null;
    return { kind: "reminder", dry_run: true, would_send: jobs.length, sample_subject: sample };
  }
  return { kind: "reminder", candidates: candidates.size, ...(await runJobs(admin, cfg, jobs)) };
}

/**
 * Saved-place alerts. public.detect_saved_status_changes() (cron, after each directory refresh) writes the events;
 * this mails them. One email per student covering every unmailed event from the last 7 days. The dedupe key is a hash
 * of the event ids, so a re-run sends nothing twice and new events later the same day still get their own email.
 */
async function runSavedAlerts(admin: Admin, dry: boolean) {
  const cfg = loadConfig();
  const { data, error } = await admin.rpc("saved_alerts_pending", { p_days: 7, p_limit: 300 });
  if (error) throw new Error(`saved_alerts_pending failed: ${error.message}`);
  const rows = (data ?? []) as Array<{ user_id: string; email: string; full_name: string | null; token: string; events: SavedEvent[] }>;
  const jobs: Job[] = [];
  const idsByKey = new Map<string, string[]>();
  for (const r of rows) {
    const { shown, more, ids } = batchForEmail(r.events ?? []);
    if (!shown.length) continue;
    const key = savedAlertKey(ids);
    idsByKey.set(`${r.user_id}|${key}`, ids);
    jobs.push({
      userId: r.user_id,
      kind: "saved_alert",
      dedupeKey: key,
      meta: { events: ids.length, places: shown.length + more },
      input: { to: r.email, token: r.token, template: savedAlertEmail(firstNameOf(r.full_name), shown, more, cfg.siteUrl) },
    });
  }
  if (dry) {
    const sample = jobs[0] ? composeEmail(cfg, { kind: "saved_alert", ...jobs[0].input, preview: true }).rendered.subject : null;
    return { kind: "saved_alert", dry_run: true, would_send: jobs.length, sample_subject: sample };
  }
  const result = await runJobs(admin, cfg, jobs);

  // Mark events mailed for every student whose email is recorded as sent (also repairs a run that sent but failed to mark).
  let marked = 0;
  if (jobs.length) {
    const { data: sent } = await admin
      .from("email_log")
      .select("user_id, dedupe_key")
      .eq("kind", "saved_alert")
      .in("status", ["sent", "delivered", "bounced", "complained"])
      .in("dedupe_key", [...new Set(jobs.map((j) => j.dedupeKey))]);
    const ids: string[] = [];
    for (const s of (sent ?? []) as Array<{ user_id: string; dedupe_key: string }>) ids.push(...(idsByKey.get(`${s.user_id}|${s.dedupe_key}`) ?? []));
    if (ids.length) {
      const { data: n } = await admin.rpc("saved_alerts_mark", { p_event_ids: ids });
      marked = Number(n ?? 0);
    }
  }
  return { kind: "saved_alert", candidates: jobs.length, marked_events: marked, ...result };
}

async function openingsFor(admin: Admin, cache: Map<string, { total: number; places: OpeningPlace[] }>, city: string | null, state: string | null) {
  const code = stateCode(state);
  if (!city || !code) return { total: 0, places: [] as OpeningPlace[] };
  const k = `${code}|${city.toLowerCase()}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const { data, error } = await admin.rpc("mcp_search_opportunities", {
    p_state: code,
    p_city: city,
    p_statuses: ["accepting", "rolling", "opening_soon"],
    p_limit: 8,
  });
  let out = { total: 0, places: [] as OpeningPlace[] };
  if (!error && data) {
    // deno-lint-ignore no-explicit-any
    const res = data as { total?: number; results?: any[] };
    out = {
      total: Number(res.total ?? res.results?.length ?? 0),
      places: (res.results ?? []).map((r) => ({
        name: String(r.name ?? ""),
        city: r.city ?? null,
        state: r.state ?? null,
        status: String(r.application?.status ?? ""),
        slug: String(r.slug ?? ""),
      })).filter((p) => p.name && p.slug && p.status),
    };
  } else if (error) console.warn("[send-notifications] openings lookup failed", error.message);
  cache.set(k, out);
  return out;
}

async function runWeekly(admin: Admin, dry: boolean) {
  const cfg = loadConfig();
  const now = new Date();
  const today = dayKey(now);
  const cache = new Map<string, { total: number; places: OpeningPlace[] }>();
  const out: Record<string, unknown> = {};

  // ---- digest (opt-in)
  const dKey = digestKey(now);
  const digestUsers = await pendingUsers(admin, "digest", dKey);
  const digestJobs: Job[] = [];
  if (digestUsers.size) {
    const ids = [...digestUsers.keys()];
    const [profiles, hours, due] = await Promise.all([
      admin.from("profiles").select("id, hours_goal").in("id", ids),
      admin.from("experience_entries").select("user_id, hours").in("user_id", ids).limit(50_000),
      loadDue(admin, today, 14),
    ]);
    const goal = new Map<string, number | null>(((profiles.data ?? []) as Array<{ id: string; hours_goal: number | null }>).map((p) => [p.id, p.hours_goal]));
    const logged = new Map<string, number>();
    for (const h of (hours.data ?? []) as Array<{ user_id: string; hours: number | null }>) logged.set(h.user_id, (logged.get(h.user_id) ?? 0) + Number(h.hours ?? 0));
    for (const [uid, u] of digestUsers) {
      const follow = splitDue(due.followUps.get(uid) ?? [], [], today, { lookbackDays: 14 }).followUps.length;
      const near = await openingsFor(admin, cache, u.city, u.state);
      const data = { hoursLogged: logged.get(uid) ?? 0, hoursGoal: goal.get(uid) ?? null, followUps: follow, openingsNear: near.total, city: u.city };
      if (!digestHasContent(data)) continue;
      digestJobs.push({ userId: uid, kind: "digest", dedupeKey: dKey, input: { to: u.email, token: u.token, template: weeklyDigest(firstNameOf(u.full_name), data, cfg.siteUrl) } });
    }
  }
  out.digest = dry ? { dry_run: true, would_send: digestJobs.length } : await runJobs(admin, cfg, digestJobs);

  // ---- new openings near you (opt-in); skips places already mentioned in this person's previous openings email
  const oKey = openingsKey(now);
  const openUsers = await pendingUsers(admin, "openings", oKey);
  const openJobs: Job[] = [];
  for (const [uid, u] of openUsers) {
    const near = await openingsFor(admin, cache, u.city, u.state);
    if (!near.places.length || !u.city) continue;
    const { data: prev } = await admin.from("email_log").select("meta").eq("user_id", uid).eq("kind", "openings").in("status", ["sent", "delivered", "bounced", "complained"]).order("created_at", { ascending: false }).limit(1);
    const seen = new Set<string>(((prev?.[0]?.meta as { slugs?: string[] } | null)?.slugs) ?? []);
    const fresh = near.places.filter((p) => !seen.has(p.slug));
    if (!fresh.length) continue;
    openJobs.push({
      userId: uid,
      kind: "openings",
      dedupeKey: oKey,
      meta: { slugs: [...new Set([...seen, ...fresh.slice(0, 5).map((p) => p.slug)])].slice(-50) },
      input: { to: u.email, token: u.token, template: openingsEmail(firstNameOf(u.full_name), u.city, fresh, cfg.siteUrl) },
    });
  }
  out.openings = dry ? { dry_run: true, would_send: openJobs.length } : await runJobs(admin, cfg, openJobs);
  return out;
}

serve(async (req: Request): Promise<Response> => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const denied = requireCron(req);
  if (denied) return denied;

  let body: { mode?: string; dry_run?: boolean } = {};
  try {
    body = await req.json();
  } catch {
    // empty body: defaults
  }
  const mode = body.mode === "daily" || body.mode === "weekly" || body.mode === "saved_alerts" ? body.mode : "auto";
  const dry = body.dry_run === true;
  const cfg = loadConfig();
  if (!cfg.configured && !dry) {
    console.warn("[send-notifications] email not configured (RESEND_API_KEY / EMAIL_FROM): nothing sent");
    return json({ ok: true, configured: false, sent: 0, message: "Email is not configured; nothing sent" });
  }

  const admin = adminClient();
  try {
    const result: Record<string, unknown> = { ok: true, configured: cfg.configured, dry_run: dry };
    // Each part runs on its own, so one failing query does not stop the others.
    const part = async (name: string, fn: () => Promise<unknown>) => {
      try {
        result[name] = await fn();
      } catch (err) {
        console.error(`[send-notifications] ${name} failed`, err instanceof Error ? err.message : err);
        result[name] = { ok: false, error: "failed; see function logs" };
        result.ok = false;
      }
    };
    if (mode === "daily" || mode === "auto") await part("reminders", () => runDaily(admin, dry));
    if (mode === "saved_alerts" || mode === "auto") await part("saved_alerts", () => runSavedAlerts(admin, dry));
    if (mode === "weekly" || (mode === "auto" && new Date().getUTCDay() === 1)) await part("weekly", () => runWeekly(admin, dry));
    return json(result);
  } catch (err) {
    console.error("[send-notifications] failed", err instanceof Error ? err.message : err);
    return json({ ok: false, error: "Notification run failed; see function logs" }, 500);
  }
});
