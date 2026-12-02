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
  verificationEmail,
} from "../../../supabase/functions/_shared/email/templates";
import {
  announcementKey,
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
  it("includes preheader, one button, text part, dark-mode css and no remote images", () => {
    const c = composeEmail(cfgFull, { kind: "announcement", to: "a@b.co", template: announcementBackOnline("Sam", "https://s.test"), token: TOKEN });
    expect(c.rendered.html).toContain("Here is what is new");
    expect(c.rendered.html).toContain("prefers-color-scheme:dark");
    expect(c.rendered.html).not.toMatch(/<img/i);
    expect(c.rendered.html.match(/class="ch-btn"[^>]*>\s*<a /g)?.length).toBe(1);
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
    expect(t.content.paragraphs).toEqual(["Hi Sam line two", "Second paragraph"]);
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
