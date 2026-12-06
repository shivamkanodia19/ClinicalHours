import { describe, expect, it } from "vitest";
import { budgetLine, campaignHealth, campaignLabel, pct, rate, recipientFilters, recipientStatus } from "./delivery";
import { sendBudget, intSetting } from "../../../supabase/functions/_shared/email/policy";
import { parseDeliveryEvent, signWebhook, statusFromLastEvent, verifyWebhook } from "../../../supabase/functions/_shared/email/webhook";
import { passwordResetEmail } from "../../../supabase/functions/_shared/email/templates";
import { composeEmail } from "../../../supabase/functions/_shared/email/compose";
import { readEmailConfig } from "../../../supabase/functions/_shared/email/config";

describe("daily send budget", () => {
  it("keeps the reserve back for account mail", () => {
    expect(sendBudget(100, 15, 0)).toBe(85);
    expect(sendBudget(100, 15, 80)).toBe(5);
    expect(sendBudget(100, 15, 85)).toBe(0);
    expect(sendBudget(100, 15, 140)).toBe(0);
  });
  it("reads settings and falls back on junk", () => {
    expect(intSetting("500", 100, 1)).toBe(500);
    expect(intSetting("", 100)).toBe(100);
    expect(intSetting(undefined, 100)).toBe(100);
    expect(intSetting("abc", 100)).toBe(100);
    expect(intSetting("0", 100, 1)).toBe(100);
    expect(intSetting("0", 15)).toBe(0);
  });
});

describe("resend webhook", () => {
  const secret = "whsec_" + btoa("0123456789abcdef0123456789abcdef");
  const body = JSON.stringify({ type: "email.bounced", created_at: "2026-12-05T22:40:00.000Z", data: { email_id: "abc-123", to: ["Student@Example.com"], bounce: { type: "Permanent" } } });
  const now = 1_800_000_000_000;
  const ts = String(now / 1000);

  it("accepts a body signed with the secret", async () => {
    const sig = await signWebhook(secret, "msg_1", ts, body);
    expect(await verifyWebhook(secret, { id: "msg_1", timestamp: ts, signature: `v1,${sig}` }, body, now)).toBe(true);
    expect(await verifyWebhook(secret, { id: "msg_1", timestamp: ts, signature: `v1,wrong v1,${sig}` }, body, now)).toBe(true);
  });
  it("refuses a changed body, a wrong secret, a stale timestamp and missing parts", async () => {
    const sig = await signWebhook(secret, "msg_1", ts, body);
    const h = { id: "msg_1", timestamp: ts, signature: `v1,${sig}` };
    expect(await verifyWebhook(secret, h, body + " ", now)).toBe(false);
    expect(await verifyWebhook("whsec_" + btoa("another-secret-another-secret"), h, body, now)).toBe(false);
    expect(await verifyWebhook(secret, h, body, now + 6 * 60 * 1000)).toBe(false);
    expect(await verifyWebhook(null, h, body, now)).toBe(false);
    expect(await verifyWebhook(secret, { ...h, signature: null }, body, now)).toBe(false);
    expect(await verifyWebhook(secret, { ...h, signature: `v2,${sig}` }, body, now)).toBe(false);
  });
  it("maps the events we track and ignores the rest", () => {
    expect(parseDeliveryEvent(JSON.parse(body))).toEqual({ providerId: "abc-123", type: "bounced", at: "2026-12-05T22:40:00.000Z", bounceType: "Permanent", email: "student@example.com" });
    expect(parseDeliveryEvent({ type: "email.delivered", data: { email_id: "x", to: "a@b.co" } })).toMatchObject({ type: "delivered", bounceType: null, email: "a@b.co" });
    expect(parseDeliveryEvent({ type: "email.complained", data: { email_id: "x" } })).toMatchObject({ type: "complained", email: null });
    expect(parseDeliveryEvent({ type: "email.clicked", data: { email_id: "x" } })).toBeNull();
    expect(parseDeliveryEvent({ type: "email.bounced", data: {} })).toBeNull();
    expect(parseDeliveryEvent(null)).toBeNull();
  });
});

describe("password reset email", () => {
  const cfg = readEmailConfig((n) => ({ RESEND_API_KEY: "k", EMAIL_FROM: "ClinicalHours <hello@updates.clinicalhours.org>", SUPABASE_URL: "https://x.supabase.co" } as Record<string, string>)[n]);
  it("is account mail: the link, no unsubscribe, no problems", () => {
    const url = "https://www.clinicalhours.org/reset-password?token=abc";
    const c = composeEmail(cfg, { kind: "password_reset", to: "a@b.co", template: passwordResetEmail(url) });
    expect(c.problems).toEqual([]);
    expect(c.message.headers).toBeUndefined();
    expect(c.rendered.subject).toBe("Reset your ClinicalHours password");
    expect(c.rendered.html).toContain(url.replace("&", "&amp;"));
    expect(c.rendered.text).toContain(url);
    expect(c.rendered.text).not.toMatch(/unsubscribe/i);
    expect(c.rendered.text).toContain("1 hour");
  });
});

describe("delivery numbers", () => {
  it("rates and percentages", () => {
    expect(rate(3, 200)).toBeCloseTo(0.015);
    expect(rate(1, 0)).toBe(0);
    expect(pct(0.015)).toBe("1.5%");
    expect(pct(0)).toBe("0%");
    expect(pct(0.5)).toBe("50%");
  });
  it("flags a campaign over the bounce or complaint line", () => {
    expect(campaignHealth({ total: 200, bounced: 3, complained: 0, waiting: 0 })).toBe("ok");
    expect(campaignHealth({ total: 200, bounced: 5, complained: 0, waiting: 0 })).toBe("stop");
    expect(campaignHealth({ total: 200, bounced: 0, complained: 1, waiting: 0 })).toBe("stop");
    expect(campaignHealth({ total: 200, bounced: 0, complained: 0, waiting: 200 })).toBe("unknown");
    expect(campaignHealth({ total: 0, bounced: 0, complained: 0, waiting: 0 })).toBe("unknown");
  });
  it("labels rows and the budget", () => {
    expect(campaignLabel({ kind: "announcement", subject: "ClinicalHours is back up" })).toBe("Announcement: ClinicalHours is back up");
    expect(campaignLabel({ kind: "password_reset", subject: "Reset your ClinicalHours password" })).toBe("Password reset");
    expect(budgetLine({ limit: 100, reserve: 15, sentToday: 20, left: 65 })).toContain("65 left");
    expect(budgetLine({ limit: 100, reserve: 15, sentToday: 0, left: null })).toContain("not available");
  });
});

describe("recipient detail", () => {
  const row = { kind: "announcement", campaign: "announcement:x", subject: "Hi", total: 200, delivered: 150, bounced: 2, complained: 0, failed: 1, waiting: 48, last_sent: null };
  it("lists filters with counts and drops empty ones", () => {
    expect(recipientFilters(row).map((f) => `${f.key}:${f.count}`)).toEqual(["all:201", "delivered:150", "bounced:2", "sent:48", "failed:1"]);
  });
  it("explains each status in plain words", () => {
    expect(recipientStatus({ status: "bounced", bounce_type: "Permanent", error: null, attempts: 1 }).detail).toContain("do-not-mail");
    expect(recipientStatus({ status: "bounced", bounce_type: "Transient", error: null, attempts: 1 }).detail).toContain("Soft bounce");
    expect(recipientStatus({ status: "failed", bounce_type: null, error: "quota", attempts: 3 }).detail).toBe("Not sent: quota (3 tries).");
    expect(recipientStatus({ status: "sent", bounce_type: null, error: null, attempts: 1 }).label).toBe("No report yet");
  });
  it("maps Resend's last_event without treating an unknown bounce as hard", () => {
    expect(statusFromLastEvent("opened")).toEqual({ type: "delivered", bounceType: null });
    expect(statusFromLastEvent("bounced")).toEqual({ type: "bounced", bounceType: "Unknown" });
    expect(statusFromLastEvent("delivery_delayed")).toBeNull();
    expect(statusFromLastEvent(undefined)).toBeNull();
  });
});
