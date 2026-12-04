import { describe, expect, it, vi } from "vitest";
import { readEmailConfig, emailStatus } from "../../../supabase/functions/_shared/email/config";
import { composeEmail } from "../../../supabase/functions/_shared/email/compose";
import { esc, renderHtml, renderText, safeUrl } from "../../../supabase/functions/_shared/email/layout";
import {
  announcementBackOnline,
  announcementCustom,
  reminderEmail,
  weeklyDigest,
  openingsEmail,
  savedAlertEmail,
  verificationEmail,
} from "../../../supabase/functions/_shared/email/templates";
import {
  announcementKey,
  batchForEmail,
  savedAlertKey,
  savedTransition,
  type SavedEvent,
  digestHasContent,
  digestKey,
  dayKey,
  firstNameOf,
  hoursProgress,
  isEligible,
  isoWeekKey,
  shortHash,
  splitDue,
  stateCode,
} from "../../../supabase/functions/_shared/email/policy";
import { sendBatch, sendEmail } from "../../../supabase/functions/_shared/email/send";

const TOKEN = "11111111-2222-4333-8444-555555555555";
const env = (o: Record<string, string>) => readEmailConfig((n) => o[n]);
const cfgFull = env({
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "ClinicalHours <hello@updates.example.org>",
  EMAIL_REPLY_TO: "inbox@example.org",
  EMAIL_POSTAL_ADDRESS: "1 Main St, Springfield",
  SUPABASE_URL: "https://abc.supabase.co",
});

describe("config", () => {
  it("is not configured without a key and a from address, and never exposes values", () => {
    expect(env({}).configured).toBe(false);
    expect(env({ RESEND_API_KEY: "k" }).configured).toBe(false);
    expect(cfgFull.configured).toBe(true);
    expect(JSON.stringify(emailStatus(cfgFull))).not.toContain("re_test");
  });
  it("strips control characters from env values", () => {
    expect(env({ EMAIL_FROM: "A <a@b.co>\r\nBcc: x@y.z" }).from).not.toMatch(/[\r\n]/);
  });
});

describe("rendering", () => {
  it("escapes user-supplied strings in html and keeps them literal in text", () => {
    const t = reminderEmail(`<img src=x onerror=alert(1)>`, [{ name: `"><script>x</script>`, date: "2026-12-01" }], [], "https://s.test");
    const c = composeEmail(cfgFull, { kind: "reminder", to: "a@b.co", template: t, token: TOKEN });
    expect(c.rendered.html).not.toContain("<script>");
    expect(c.rendered.html).not.toContain("<img src=x");
    expect(c.rendered.html).toContain("&lt;script&gt;");
    expect(c.rendered.text).toContain("<script>");
    expect(esc(`a&b"c'd`)).toBe("a&amp;b&quot;c&#39;d");
  });
  it("only renders http(s) links", () => {
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("https://x.test/a")).toBe("https://x.test/a");
    const html = renderHtml(
      { preheader: "p", heading: "h", paragraphs: ["x"], button: { label: "Go", url: "javascript:alert(1)" } },
      { reason: "r" },
      "s",
    );
    expect(html).not.toContain("javascript:");
  });
  it("includes preheader, one button, text part, light-only color scheme and only the logo image", () => {
    const c = composeEmail(cfgFull, { kind: "announcement", to: "a@b.co", template: announcementBackOnline("Sam", "https://s.test"), token: TOKEN });
    expect(c.rendered.html).toContain("Here is what is new");
    expect(c.rendered.html).toContain("color-scheme:light only");
    expect(c.rendered.html.match(/<img/gi)?.length).toBe(1);
    expect(c.rendered.html).toContain('src="https://www.clinicalhours.org/logo.png"');
    expect(c.rendered.html.match(/class="ch-btn"/g)?.length).toBe(1);
    expect(c.rendered.text).toContain("Open your dashboard: https://s.test/dashboard");
    expect(c.rendered.text).toContain("Hi Sam,");
  });
});

describe("compose: unsubscribe and headers", () => {
  it("adds one-click headers, visible unsubscribe link, preferences link and postal address to subscription mail", () => {
    const c = composeEmail(cfgFull, { kind: "announcement", to: "a@b.co", template: announcementBackOnline("Sam", "https://s.test"), token: TOKEN });
    expect(c.problems).toEqual([]);
    expect(c.message.headers?.["List-Unsubscribe"]).toBe(`<https://abc.supabase.co/functions/v1/email-unsubscribe?token=${TOKEN}>`);
    expect(c.message.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(c.rendered.html).toContain(`/unsubscribe?token=${TOKEN}`);
    expect(c.rendered.html).toContain("/settings?tab=notifications");
    expect(c.rendered.html).toContain("1 Main St, Springfield");
    expect(c.rendered.text).toContain("Unsubscribe:");
  });
  it("puts no secrets in links other than the unsubscribe token", () => {
    const c = composeEmail(cfgFull, { kind: "digest", to: "a@b.co", template: weeklyDigest("Sam", { hoursLogged: 1, hoursGoal: 10, followUps: 0, openingsNear: 0, city: null }, "https://s.test"), token: TOKEN });
    expect(c.rendered.html).not.toContain("re_test");
    expect(c.rendered.html).not.toContain("inbox@example.org");
  });
  it("flags a real send with no postal address or token, but not a preview", () => {
    const noAddr = readEmailConfig((n) => ({ RESEND_API_KEY: "k", EMAIL_FROM: "a@b.co", SUPABASE_URL: "https://abc.supabase.co" } as Record<string, string>)[n]);
    const t = announcementBackOnline("Sam", "https://s.test");
    expect(composeEmail(noAddr, { kind: "announcement", to: "a@b.co", template: t, token: TOKEN }).problems.join()).toMatch(/POSTAL/);
    expect(composeEmail(noAddr, { kind: "announcement", to: "a@b.co", template: t }).problems.join()).toMatch(/token/);
    expect(composeEmail(noAddr, { kind: "announcement", to: "a@b.co", template: t, preview: true }).problems).toEqual([]);
  });
  it("verification mail is transactional: no unsubscribe headers or links", () => {
    const c = composeEmail(cfgFull, { kind: "verification", to: "a@b.co", template: verificationEmail("Sam", "https://s.test/verify-email?token=t") });
    expect(c.message.headers).toBeUndefined();
    expect(c.rendered.html).not.toMatch(/unsubscribe/i);
    expect(c.rendered.html).toContain("Button not working?");
  });
});

describe("templates", () => {
  it("custom announcements merge first_name and split paragraphs", () => {
    const t = announcementCustom("Sam", "News {{first_name}}", "Hi {{first_name}}\nline two\n\nSecond paragraph", "https://s.test");
    expect(t.subject).toBe("News Sam");
    expect(t.content.paragraphs).toEqual(["Hi Sam\nline two", "Second paragraph"]);
  });
  it("reminder subject names the single item, or counts several", () => {
    expect(reminderEmail("S", [{ name: "Mercy", date: "2026-12-01" }], [], "https://s.test").subject).toBe("Follow up with Mercy");
    expect(reminderEmail("S", [{ name: "A", date: "2026-12-01" }], [{ name: "B", date: "2026-12-02" }], "https://s.test").subject).toBe("2 things due on your tracker");
  });
  it("digest and openings read correctly", () => {
    const d = weeklyDigest("S", { hoursLogged: 42.5, hoursGoal: 150, followUps: 1, openingsNear: 3, city: "Austin" }, "https://s.test");
    expect(d.content.bullets).toEqual(["42.5 of 150 hours logged (28%).", "1 place to follow up on.", "3 places accepting volunteers near Austin."]);
    const o = openingsEmail("S", "Austin", [{ name: "Mercy", city: "Austin", state: "TX", status: "opening_soon", slug: "m" }], "https://s.test");
    expect(o.content.bullets?.[0]).toBe("Mercy, Austin (opening soon)");
  });
});

describe("audience rules", () => {
  const base = { emailConfirmed: true, internal: false };
  it("defaults: announcements and reminders on, digest and openings off", () => {
    expect(isEligible("announcement", base)).toBe(true);
    expect(isEligible("reminder", base)).toBe(true);
    expect(isEligible("digest", base)).toBe(false);
    expect(isEligible("openings", base)).toBe(false);
  });
  it("excludes internal, unverified, anonymous and unsubscribed accounts", () => {
    expect(isEligible("announcement", { ...base, internal: true })).toBe(false);
    expect(isEligible("announcement", { ...base, emailConfirmed: false })).toBe(false);
    expect(isEligible("announcement", { ...base, anonymous: true })).toBe(false);
    expect(isEligible("announcement", { ...base, prefs: { unsubscribed_all: true } })).toBe(false);
    expect(isEligible("announcement", { ...base, prefs: { announcements: false } })).toBe(false);
    expect(isEligible("digest", { ...base, prefs: { weekly_digest: true } })).toBe(true);
  });
});

describe("dedupe keys and digest math", () => {
  it("builds stable keys", () => {
    expect(dayKey(new Date("2026-12-09T23:59:00Z"))).toBe("2026-12-09");
    expect(isoWeekKey(new Date("2026-12-07T10:00:00Z"))).toBe("2026-W50");
    expect(isoWeekKey(new Date("2026-12-13T10:00:00Z"))).toBe("2026-W50");
    expect(isoWeekKey(new Date("2027-01-01T10:00:00Z"))).toBe("2026-W53");
    expect(digestKey(new Date("2026-12-09T00:00:00Z"))).toBe("digest:2026-W50");
    expect(announcementKey("Back Online!!")).toBe("announcement:back-online-");
    expect(shortHash("a")).toBe(shortHash("a"));
    expect(shortHash("a")).not.toBe(shortHash("b"));
  });
  it("computes hours progress safely", () => {
    expect(hoursProgress(42.5, 150)).toEqual({ logged: 42.5, goal: 150, percent: 28, remaining: 107.5 });
    expect(hoursProgress(200, 150).percent).toBe(100);
    expect(hoursProgress(10, null).percent).toBeNull();
    expect(hoursProgress(NaN, 0).logged).toBe(0);
  });
  it("skips empty digests", () => {
    expect(digestHasContent({ hoursLogged: 0, hoursGoal: 100, followUps: 0, openingsNear: 0, city: null })).toBe(false);
    expect(digestHasContent({ hoursLogged: 0, hoursGoal: null, followUps: 0, openingsNear: 2, city: "X" })).toBe(true);
  });
  it("splits due reminders by window and ignores finished items", () => {
    const r = splitDue(
      [
        { id: "1", name: "today", date: "2026-12-10" },
        { id: "2", name: "stale", date: "2026-11-01" },
        { id: "3", name: "future", date: "2026-12-11" },
        { id: "4", name: "done", date: "2026-12-10", status: "Rejected" },
      ],
      [
        { id: "5", name: "soon", date: "2026-12-12" },
        { id: "6", name: "far", date: "2026-12-20" },
        { id: "7", name: "past", date: "2026-12-09" },
      ],
      "2026-12-10",
    );
    expect(r.followUps.map((i) => i.name)).toEqual(["today"]);
    expect(r.deadlines.map((i) => i.name)).toEqual(["soon"]);
  });
  it("normalises states and names", () => {
    expect(stateCode("Texas")).toBe("TX");
    expect(stateCode("tx")).toBe("TX");
    expect(stateCode("zz")).toBeNull();
    expect(firstNameOf("  Ada Lovelace ")).toBe("Ada");
    expect(firstNameOf("Anonymous User")).toBe("there");
  });
});

describe("sending", () => {
  const msg = (i: number) => ({ to: `u${i}@x.co`, subject: "s", html: "<p>h</p>", text: "t", idempotencyKey: `k${i}` });

  it("is a no-op without configuration: no fetch, no throw", async () => {
    const f = vi.fn();
    const r = await sendEmail(env({}), msg(1), f as unknown as typeof fetch);
    expect(r).toMatchObject({ ok: false, notConfigured: true });
    const b = await sendBatch(env({}), [msg(1), msg(2)], { fetchImpl: f as unknown as typeof fetch });
    expect(b.every((x) => !x.ok && x.notConfigured)).toBe(true);
    expect(f).not.toHaveBeenCalled();
  });

  it("sends reply_to, headers, text and an idempotency key", async () => {
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "abc" }), { status: 200 }));
    const r = await sendEmail(cfgFull, { ...msg(1), headers: { "List-Unsubscribe": "<https://x>" } }, f as unknown as typeof fetch);
    expect(r).toEqual({ ok: true, id: "abc" });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe("k1");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ from: "ClinicalHours <hello@updates.example.org>", reply_to: "inbox@example.org", to: ["u1@x.co"], text: "t" });
    expect(body.headers["List-Unsubscribe"]).toBe("<https://x>");
  });

  it("batches 100 per call, pacing between calls, and maps ids back in order", async () => {
    const f = vi.fn().mockImplementation(async (_u: string, init: RequestInit) => {
      const n = JSON.parse(init.body as string).length;
      return new Response(JSON.stringify({ data: Array.from({ length: n }, (_, i) => ({ id: `id${i}` })) }), { status: 200 });
    });
    const sleep = vi.fn().mockResolvedValue(undefined);
    const res = await sendBatch(cfgFull, Array.from({ length: 250 }, (_, i) => msg(i)), { fetchImpl: f as unknown as typeof fetch, sleep });
    expect(f).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(res).toHaveLength(250);
    expect(res[0]).toEqual({ ok: true, id: "id0" });
  });

  it("stops at a quota error and reports the rest as retryable", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: "daily_quota_exceeded: limit reached" }), { status: 429 }));
    const res = await sendBatch(cfgFull, Array.from({ length: 150 }, (_, i) => msg(i)), { fetchImpl: f as unknown as typeof fetch, sleep: async () => {} });
    expect(f).toHaveBeenCalledTimes(1);
    expect(res.every((r) => !r.ok && r.retryable)).toBe(true);
  });

  it("isolates a bad address when a batch fails validation", async () => {
    const f = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
      if (url.endsWith("/batch")) return new Response(JSON.stringify({ message: "Invalid `to` field" }), { status: 422 });
      const to = JSON.parse(init.body as string).to[0];
      return to === "u1@x.co" ? new Response(JSON.stringify({ message: "bad address" }), { status: 422 }) : new Response(JSON.stringify({ id: "ok" }), { status: 200 });
    });
    const res = await sendBatch(cfgFull, [msg(0), msg(1), msg(2)], { fetchImpl: f as unknown as typeof fetch, sleep: async () => {} });
    expect(res.map((r) => r.ok)).toEqual([true, false, true]);
  });
});

describe("saved-place alerts", () => {
  const ev = (o: Partial<SavedEvent> = {}): SavedEvent => ({
    id: "e1", to_status: "accepting", from_status: "closed", opens_on: null, checked_on: "2026-12-02",
    name: "Mercy Hospital", location: "Austin, TX", slug: "mercy-hospital-austin", ...o,
  });

  it("alerts for moves up the ladder and for open -> closed, nothing else", () => {
    expect(savedTransition("unknown", "accepting")).toBe("first_check");
    expect(savedTransition("closed", "rolling")).toBe("opened");
    expect(savedTransition("unknown", "opening_soon")).toBe("opened");
    expect(savedTransition("opening_soon", "accepting")).toBe("opened");
    expect(savedTransition(null, "accepting")).toBe("first_check");
    expect(savedTransition("rolling", "accepting")).toBeNull();
    expect(savedTransition("accepting", "opening_soon")).toBeNull();
    expect(savedTransition("accepting", "closed")).toBe("closed");
    expect(savedTransition("unknown", "closed")).toBeNull();
    expect(savedTransition("rolling", "unknown")).toBeNull();
  });

  it("is eligible by default, and off for saved_alerts=false or unsubscribe", () => {
    expect(isEligible("saved_alert", { emailConfirmed: true, internal: false })).toBe(true);
    expect(isEligible("saved_alert", { emailConfirmed: true, internal: false, prefs: { saved_alerts: false } })).toBe(false);
    expect(isEligible("saved_alert", { emailConfirmed: true, internal: false, prefs: { unsubscribed_all: true } })).toBe(false);
    expect(isEligible("saved_alert", { emailConfirmed: false, internal: false })).toBe(false);
  });

  it("batches several places into one email, drops closed events, keeps the newest event per place", () => {
    const b = batchForEmail([
      ev({ id: "a", slug: "one", to_status: "opening_soon" }),
      ev({ id: "b", slug: "one", to_status: "accepting" }),
      ev({ id: "c", slug: "two" }),
      ev({ id: "d", slug: "three", to_status: "closed" }),
    ]);
    expect(b.shown.map((e) => e.slug)).toEqual(["one", "two"]);
    expect(b.shown[0].to_status).toBe("accepting");
    expect(b.ids).toEqual(["a", "b", "c"]);
    expect(b.more).toBe(0);
  });

  it("never mails a first check (unknown -> open)", () => {
    expect(batchForEmail([ev({ id: "f", from_status: "unknown" }), ev({ id: "g", slug: "two", from_status: null })]).shown).toEqual([]);
    expect(batchForEmail([ev({ id: "h", from_status: "unknown", to_status: "opening_soon" })]).shown).toHaveLength(1);
  });

  it("caps the list and counts the rest", () => {
    const many = Array.from({ length: 11 }, (_, i) => ev({ id: `x${i}`, slug: `place-${i}` }));
    const b = batchForEmail(many);
    expect(b.shown).toHaveLength(8);
    expect(b.more).toBe(3);
  });

  it("dedupe key depends on the set of events, not their order", () => {
    expect(savedAlertKey(["b", "a"])).toBe(savedAlertKey(["a", "b"]));
    expect(savedAlertKey(["a"])).not.toBe(savedAlertKey(["a", "b"]));
    expect(savedAlertKey(["a"])).toMatch(/^saved:[0-9a-f]{8}$/);
  });

  it("single place: honest copy, one button to the listing, a quiet stop link, plain text part", () => {
    const t = savedAlertEmail("Alex", [ev()], 0, "https://site.example");
    const c = composeEmail(cfgFull, { kind: "saved_alert", to: "a@b.co", token: TOKEN, template: t });
    expect(c.problems).toEqual([]);
    expect(c.rendered.subject).toBe("Mercy Hospital is taking applications");
    expect(c.rendered.html).toContain("See how to apply");
    expect(c.rendered.html).toContain("https://site.example/opportunities/mercy-hospital-austin");
    expect(c.rendered.html).toContain("Stop alerts for this place");
    expect(c.rendered.html).toContain("alerts=off");
    expect(c.rendered.html).toContain("We checked their page on Dec 2.");
    expect(c.rendered.html).toContain("Confirm on their site before you apply.");
    expect(c.rendered.text).toContain("See how to apply: https://site.example/opportunities/mercy-hospital-austin");
    expect(c.rendered.text).toContain("Stop alerts for this place: https://site.example/opportunities/mercy-hospital-austin?alerts=off");
    expect(c.message.headers?.["List-Unsubscribe"]).toContain(TOKEN);
  });

  it("opening soon shows the date when known", () => {
    const t = savedAlertEmail("Alex", [ev({ to_status: "opening_soon", opens_on: "2027-01-15" })], 0, "https://site.example");
    expect(t.subject).toBe("Mercy Hospital is opening soon");
    expect(t.content.bullets?.[0]).toContain("around Jan 15");
  });

  it("several places: one email, button to the tracker, no per-place stop link, 'and N more'", () => {
    const t = savedAlertEmail("Alex", [ev({ slug: "a" }), ev({ id: "e2", slug: "b", name: "Lakeview Clinic" })], 2, "https://site.example");
    expect(t.subject).toBe("4 places you saved have opened");
    expect(t.content.button?.url).toBe("https://site.example/tracker");
    expect(t.content.quietLink).toBeUndefined();
    expect(t.content.bullets?.at(-1)).toContain("And 2 more");
  });

  it("escapes place names and ignores unsafe slugs", () => {
    const evil = ev({ name: '<script>alert(1)</script> "Clinic"', slug: 'x"><img src=1>' });
    const t = savedAlertEmail("<b>Al</b>", [evil], 0, "https://site.example");
    const html = renderHtml(t.content, { reason: "r" }, t.subject);
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=1");
    expect(html).toContain("&lt;script&gt;");
    expect(t.content.quietLink).toBeUndefined();
    expect(t.content.button?.url).toBe("https://site.example/tracker");
    expect(renderText(t.content, { reason: "r" })).not.toContain("javascript:");
  });

  it("a quiet link with a non-http url is not rendered", () => {
    const html = renderHtml({ preheader: "p", heading: "h", paragraphs: ["x"], quietLink: { label: "Stop", url: "javascript:alert(1)" } }, { reason: "r" }, "s");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("Stop");
  });
});
