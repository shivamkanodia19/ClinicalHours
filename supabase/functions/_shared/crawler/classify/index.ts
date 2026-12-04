// GENERATED COPY of crawler/src/classify/index.ts by scripts/sync-check-listing.mjs. Do not edit; change the crawler file and re-run the script.
// classify(text, url, links, fetchedOn) -> ClassifyResult. Pure and deterministic. Prefers 'unknown' over guessing.
import { extractVolunteerEmail, type MailtoLink } from "./contact.ts";
import { extractRequirements } from "./requirements.ts";
import type { ClassifyResult, ClosedReason, Confidence, Link, ProgramKind } from "../types.ts";
import { extractAge } from "./age.ts";
import { applyGuards } from "./guards.ts";
import { bestApplyLink, detectPlatforms, PLATFORM_SIGNALS, platformOfUrl } from "./platforms.ts";
import { evidenceFor, findSignals, isInjection, sentenceSpans, hasLiveApplyInstruction, hasUndatedFuture, type Signal } from "./rules.ts";

export { CLASSIFIER_VERSION } from "../types.ts";

// ---------------------------------------------------------------- program kind
const KIND_RES: [ProgramKind, RegExp][] = [
  ["ems_ride_along", /ride[- ]?along/gi],
  ["shadowing", /shadow/gi],
  ["teen_volunteer", /\bteens?\b|junior|high[- ]?school|\byouth\b/gi],
  ["student_volunteer", /student|college|undergrad|pre-?health|pre-?med|intern(?:ship)?s?\b/gi],
];

export function inferProgram(url: string, title: string, text: string): ProgramKind {
  const head = `${decodeURIComponentSafe(url)} ${title}`;
  for (const [kind, re] of KIND_RES) if (head.match(re)) return kind;
  const volunteerMentions = (text.match(/volunteer/gi) ?? []).length;
  let best: ProgramKind = "general_volunteer", bestN = 0;
  for (const [kind, re] of KIND_RES) {
    const n = (text.match(re) ?? []).length;
    if (n > bestN) { best = kind; bestN = n; }
  }
  return bestN >= 5 && bestN > volunteerMentions ? best : "general_volunteer";
}

function decodeURIComponentSafe(s: string): string {
  try { return decodeURIComponent(s); } catch { return s; }
}

// ---------------------------------------------------------------- helpers
const APPLY_ANCHOR = /^(?:apply(?: now| online| today| here)?|click here to apply|start (?:your |an? )?application|submit (?:your |an? )?(?:volunteer )?application|(?:online |volunteer |student |teen )?application(?: form)?|become a volunteer|volunteer (?:sign[ -]?up|registration|now)|register(?: now| here)?|sign[ -]?up)\b/i;

function absoluteHttp(href: string): string | null {
  try {
    const u = new URL(href);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    return u.toString();
  } catch { return null; }
}

function pickApplyUrl(url: string, links: Link[], platformLink: Link | null): string | null {
  if (platformOfUrl(url)) return absoluteHttp(url);
  if (platformLink) return absoluteHttp(platformLink.href);
  const a = links.find((l) => APPLY_ANCHOR.test(l.text.trim()) && absoluteHttp(l.href));
  return a ? absoluteHttp(a.href) : null;
}

const uniq = <T>(xs: T[]): T[] => [...new Set(xs)];
const min = (xs: string[]): string => [...xs].sort()[0];

function cleanEvidence(text: string, spans: ReturnType<typeof sentenceSpans>, s: Signal): string | null {
  let ev = evidenceFor(text, spans, s.start, s.end);
  if (isInjection(ev)) ev = s.phrase.replace(/\s+/g, " ").trim().slice(0, 200);   // quote only the matched phrase
  return isInjection(ev) || !ev ? null : ev;
}

function platformTextSignals(url: string, text: string): Signal[] {
  const p = platformOfUrl(url);
  const sig = p && PLATFORM_SIGNALS[p.id];
  if (!sig) return [];
  const out: Signal[] = [];
  for (const re of sig.closed) for (const m of text.matchAll(new RegExp(re.source, "gi")))
    out.push({ kind: "CLOSED", subtype: "platform", start: m.index!, end: m.index! + m[0].length, phrase: m[0] });
  for (const re of sig.open) for (const m of text.matchAll(new RegExp(re.source, "gi")))
    out.push({ kind: "OPEN", subtype: "platform", start: m.index!, end: m.index! + m[0].length, phrase: m[0] });
  return out;
}

// ---------------------------------------------------------------- classify
export function classify(text: string, url: string, links: Link[], fetchedOn: string, title = "", mailtos: MailtoLink[] = []): ClassifyResult {
  return applyGuards(classifyCore(text, url, links, fetchedOn, title, mailtos), url, fetchedOn);
}

function hostOf(url: string): string {
  try { return new URL(url).hostname; } catch { return ""; }
}

function classifyCore(text: string, url: string, links: Link[], fetchedOn: string, title: string, mailtos: MailtoLink[]): ClassifyResult {
  const spans = sentenceSpans(text);
  const signals = [...findSignals(text, fetchedOn), ...platformTextSignals(url, text)];
  const of = (k: Signal["kind"]) => signals.filter((s) => s.kind === k);
  const closed = of("CLOSED"), open = of("OPEN"), future = of("FUTURE"), rolling = of("ROLLING");
  const phraseOpen = open.filter((s) => s.subtype !== "deadline");

  const hits = detectPlatforms(links);
  const platform = platformOfUrl(url)?.id ?? hits[0]?.platform.id ?? null;
  const age = extractAge(text);
  const reasons: string[] = [];

  const contact = extractVolunteerEmail(text, mailtos, hostOf(url));
  const res: ClassifyResult = {
    status: "unknown", program: inferProgram(url, title, text), opens_on: null, closes_on: null,
    min_age: age.min_age, requirements: extractRequirements(text), apply_url: pickApplyUrl(url, links, bestApplyLink(hits)), platform,
    volunteer_email: contact?.email ?? null, volunteer_email_source: contact?.source ?? null,
    evidence: null, confidence: "low", closed_reason: null, conflict: false, reasons,
  };
  const set = (status: ClassifyResult["status"], confidence: Confidence, ev: Signal | null, why: string): ClassifyResult => {
    res.status = status; res.confidence = confidence; reasons.push(why);
    if (ev) {
      res.evidence = cleanEvidence(text, spans, ev);
      if (res.evidence === null) {                 // never publish a status with no (safe) quote
        res.status = "unknown"; res.confidence = "low"; reasons.push("evidence_rejected");
      }
    }
    return finish();
  };
  const finish = (): ClassifyResult => {
    if (res.status === "unknown") { res.opens_on = null; res.closes_on = null; res.closed_reason = null; }
    if (!res.min_age && age.values.length > 1) {
      const note = ` [ages: ${age.values.join(",")}]`;
      res.evidence = ((res.evidence ?? "").slice(0, 200 - note.length) + note).trim().slice(0, 200);
    }
    return res;
  };

  // 1. a window that is not open yet
  if (future.length) {
    // Precision guards (tuned on the golden tune split):
    //  a) a yearless period range ("Application period: March 1 to April 30") on a page that also has a standing
    //     application portal only counts when the page names the resolved year or says "next/upcoming": otherwise it is
    //     probably one cohort's recurring window beside an always-open path, not the entry gate.
    //  b) when the program is also closed, only an explicit open/reopen promise or a dated end-of-pause (same sentence
    //     as the closure) is an opening; a bare "will be accepted from <range>" next to "<year> is closed" is ambiguous.
    const yearOf = (iso: string) => iso.slice(0, 4);
    const around = (s: Signal) => text.slice(Math.max(0, s.start - 300), Math.min(text.length, s.end + 300));
    const sameSentence = (a: Signal, b: Signal) => { const sa = spans.find((x) => a.start >= x.start && a.start < x.end); return !!sa && b.start >= sa.start && b.start < sa.end; };
    const sound = future.filter((s) => {
      if (s.subtype === "period" && hits.length && !/\b(?:19|20)\d{2}\b/.test(s.phrase)) {
        if (!new RegExp(`\\b${yearOf(s.opens_on!)}\\b|\\bnext\\b|\\bupcoming\\b`, "i").test(around(s))) return false;
      }
      if (closed.length && !/\b(?:re)?open/i.test(s.phrase) && !closed.some((c) => sameSentence(c, s))) return false;
      return true;
    });
    if (sound.length < future.length) {
      if (!sound.length) { res.conflict = closed.length > 0; reasons.push("future:ambiguous"); return finish(); }
      future.splice(0, future.length, ...sound);
    }
    if (phraseOpen.length) { res.conflict = true; reasons.push("conflict:future+open"); return finish(); }
    const dates = uniq(future.map((s) => s.opens_on!));
    const first = future.filter((s) => s.opens_on === min(dates))[0];
    res.opens_on = min(dates);
    const closes = uniq(future.map((s) => s.closes_on).filter(Boolean) as string[]);
    const deadlines = uniq(open.filter((s) => s.subtype === "deadline").map((s) => s.closes_on!));
    const closeCandidates = closes.length ? closes : deadlines;
    res.closes_on = closeCandidates.length === 1 && closeCandidates[0] > res.opens_on ? closeCandidates[0] : null;
    return set("opening_soon", dates.length === 1 ? "high" : "medium", first, dates.length === 1 ? "future" : "future:multiple_dates");
  }

  // 2. explicit open (phrase, period or future deadline)
  if (open.length) {
    if (closed.length) { res.conflict = true; reasons.push("conflict:closed+open"); return finish(); }
    const deadlines = uniq(open.map((s) => s.closes_on).filter(Boolean) as string[]);
    res.closes_on = deadlines.length === 1 ? deadlines[0] : null;
    if (rolling.length && !deadlines.length) {
      return set("rolling", "high", rolling[0], "open+rolling");
    }
    // A future deadline alone does not say the window is open today (it may be a cohort that opens later).
    if (!open.some((s) => s.subtype !== "deadline")) { reasons.push("deadline_only"); return finish(); }
    const ev = open.find((s) => s.subtype !== "phrase" && s.subtype !== "deadline") ?? open.find((s) => s.subtype !== "deadline")!;
    return set("accepting", "high", ev, `open:${ev.subtype}`);
  }

  // 3. closed
  if (closed.length) {
    if (rolling.length) { res.conflict = true; reasons.push("conflict:closed+rolling"); return finish(); }
    if (hasUndatedFuture(text, fetchedOn)) { res.conflict = true; reasons.push("conflict:closed+undated_future"); return finish(); }
    if (hasLiveApplyInstruction(text, fetchedOn, closed)) { res.conflict = true; reasons.push("conflict:closed+apply_instruction"); return finish(); }
    const ev = closed[0];
    res.closed_reason = ev.subtype === "hold" ? "paused" : ev.subtype === "not_offered" ? "not_offered" : "cycle_ended";
    return set("closed", "high", ev, `closed:${ev.subtype}`);
  }

  // 4. rolling: phrase beats platform
  if (rolling.length) return set("rolling", "high", rolling[0], "rolling:phrase");
  const own = platformOfUrl(url);
  if (own && !own.weak && !hits.length) {
    res.status = "rolling"; res.confidence = "medium"; reasons.push(`rolling:own_platform:${own.id}`);
    res.evidence = `Page is a ${own.id} application portal`;
    return finish();
  }
  // A bare "Login" link is a portal for existing volunteers, not evidence of an open application path. Use the first link that is not one.
  const isLogin = (h: (typeof hits)[number]) => /^(?:log\s?in|sign\s?in|member login|volunteer login)$/i.test(h.link.text.trim());
  const applyHits = hits.filter((h) => !isLogin(h));
  if (hits.length) {
    if (!applyHits.length) {
      reasons.push(`platform_link_login_only:${hits[0].platform.id}`);
      return finish();
    }
    const h = applyHits[0];
    const label = /[A-Za-z0-9]/.test(h.link.text) ? `: "${h.link.text.trim().slice(0, 80)}"` : "";
    res.evidence = `Links to ${h.platform.id} application portal${label}`.slice(0, 200);
    if (isInjection(res.evidence)) res.evidence = `Links to ${h.platform.id} application portal`;
    res.status = "rolling"; res.confidence = "medium"; reasons.push(`rolling:platform:${h.platform.id}`);
    return finish();
  }

  reasons.push("no_signal");
  return finish();
}
