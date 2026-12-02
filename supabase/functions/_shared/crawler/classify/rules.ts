// GENERATED COPY of crawler/src/classify/rules.ts by scripts/sync-check-listing.mjs. Do not edit; change the crawler file and re-run the script.
// Deterministic phrase rules. Pure: (text, fetchedOn) -> signals. No I/O, no clock, no LLM.
// A phrase only counts when it sits within 200 chars of a program noun, is not negated or hypothetical,
// and does not describe an old cycle (a sentence whose newest year is before the fetch year).
import { dateAtStart, daysBetween, isFutureWindow, parseDates } from "./dates.ts";

export type SignalKind = "CLOSED" | "OPEN" | "FUTURE" | "ROLLING";
export type Subtype = "closed" | "hold" | "not_offered" | "phrase" | "deadline" | "period" | "platform";

export interface Signal {
  kind: SignalKind;
  subtype: Subtype;
  start: number;
  end: number;
  phrase: string;
  opens_on?: string;
  closes_on?: string;
}

const NOUN = /volunteer|application|program|shadow|student|teen|summer|junior/i;
const SCOPE = 200;

const NEGATOR = /\b(?:not|no longer|isn['’]t|aren['’]t|never|cannot|can['’]t|unable to|currently not)\s+(?:\w+\s+){0,2}$/i;
// Future tense and qualified acceptance are not "open now": "will be accepting", "only accepting people 18+".
const FUTURE_TENSE = /\b(?:will|would|may|might|plans? to|hopes? to|expects? to|going to)\s+(?:\w+\s+){0,1}$|\bonly\s+(?:currently\s+)?$/i;
// A sentence that opens with a condition describes a hypothetical state ("If an application link is unavailable, we are not accepting...").
const CONDITIONAL_SENTENCE = /^\W*(?:if|when|once|unless|whenever)\b/i;
const HYPOTHETICAL = /\b(?:when|once|until|if|whenever|as soon as|should|after|before)\s+(?:[\w'’-]+\s+){0,3}$/i;

interface Rule { re: RegExp; kind: SignalKind; subtype: Subtype }

const CLOSED_RULES: Rule[] = [
  { kind: "CLOSED", subtype: "closed",
    re: /\b(?:not|no longer)\s+(?:currently\s+)?(?:accepting|taking)\s+(?:any\s+)?(?:new\s+)?(?:[\w-]+\s+){0,2}?(?:applications?|volunteers|students|registrations?)/gi },
  { kind: "CLOSED", subtype: "closed",
    re: /\b(?:applications?|(?:pre-?)?registrations?)\s+(?:for\s+[^.\n]{1,80}?\s+)?(?:are|is|have|has)\s+(?:now\s+|currently\s+)?(?:been\s+)?closed/gi },
  { kind: "CLOSED", subtype: "closed",
    re: /\bapplications?\s+(?:are|is)\s+(?:currently\s+)?(?:not|no longer)\s+(?:open|being accepted|available)/gi },
  { kind: "CLOSED", subtype: "closed",
    re: /\b(?:application|registration)\s+(?:period|window|deadline)\s+(?:for\s+[^.\n]{1,80}?\s+)?(?:has\s+|have\s+|is\s+(?:now\s+)?)?(?:ended|passed|closed)/gi },
  { kind: "CLOSED", subtype: "closed",
    re: /\b(?:volunteer\s+)?(?:opportunities|positions|spots|slots|placements|cohort|class)\s+(?:are|is|have been)\s+(?:all\s+|currently\s+)?(?:filled|full)\b/gi },
  { kind: "CLOSED", subtype: "closed",
    re: /\b(?:will|plan to|hope to)\s+(?:be\s+)?(?:accepting|taking|open)\s+(?:new\s+)?(?:volunteer\s+)?(?:applications?|volunteers)\s+again\b/gi },
  { kind: "CLOSED", subtype: "hold",
    re: /\bapplications?\s+(?:are|is|have been|has been)\s+(?:currently\s+|temporarily\s+)*(?:on hold|paused|suspended)/gi },
  { kind: "CLOSED", subtype: "hold",
    re: /\b(?:programs?|services|opportunities)\s+(?:is\s+|are\s+|has been\s+|have been\s+)?(?:currently\s+|temporarily\s+)?(?:on hold|paused|suspended|on pause)/gi },
  { kind: "CLOSED", subtype: "hold",
    re: /\b(?:volunteer|shadowing)\s+program\s+(?:is\s+)?(?:temporarily\s+)?closed/gi },
  { kind: "CLOSED", subtype: "closed",
    re: /\bwait\s?list\s+(?:is\s+)?(?:currently\s+)?(?:full|closed)/gi },
  { kind: "CLOSED", subtype: "not_offered",
    re: /\b(?:not|no longer)\s+(?:currently\s+)?offer(?:ing|s)\s+(?:a\s+|an\s+|any\s+|our\s+)?(?:[\w-]+\s+){0,2}?(?:volunteer|shadowing|student|teen)\s+(?:program|opportunit\w+|placements?)/gi },
];

const OPEN_RULES: Rule[] = [
  { kind: "OPEN", subtype: "phrase",
    re: /\b(?:now|currently)\s+(?:accepting|taking)\s+(?:new\s+)?volunteers/gi },
  { kind: "OPEN", subtype: "phrase",
    re: /\b(?:now\s+|currently\s+)?(?:accepting|taking)\s+(?:new\s+)?(?:volunteer\s+|student\s+|teen\s+)?applications?/gi },
  { kind: "OPEN", subtype: "phrase",
    re: /\bapplications?\s+(?:are|is)\s+(?:now\s+|currently\s+)?open\b/gi },
];

// Lead-ins that must be followed immediately by a date.
const DEADLINE_LEADS: RegExp[] = [
  /\bapply\s+by[\s:]+/gi,
  /\bapplications?\s+(?:are\s+)?due(?:\s+(?:by|on))?[\s:]+/gi,
  /\bdeadline(?:\s+(?:to apply|for applications?))?\s*(?:is|:|-|–|—)?\s*/gi,
];
const FUTURE_LEADS: RegExp[] = [
  // "applications are anticipated to open on December 2", "will reopen for a brief period beginning August 1"
  /\bapplications?\s+(?:\w+\s+){0,3}?(?:is|are)\s+(?:currently\s+)?(?:anticipated|expected|scheduled|planned|set)\s+to\s+(?:re)?(?:open|begin|start)(?:\s+(?:on|in|beginning|starting|from))?[\s:,]+/gi,
  /\bapplications?\s+(?:\w+\s+){0,6}?will\s+(?:re)?open\s+(?:for\s+[\w\s]{0,30}?)?(?:on|beginning|starting|from)[\s:,]+/gi,
  /\bapplications?\s+(?:for\s+[\w\s'’-]{0,40}?)?(?:will\s+)?(?:open|reopen|be available|become available|begin|start|be accepted)s?(?:\s+(?:on|in|beginning|starting|from)){0,2}[\s:,]+/gi,
];
// "new volunteer applications are temporarily paused ... until January 8, 2027": a dated end of a pause is an opening date.
const UNTIL_LEADS: RegExp[] = [
  /\b(?:paused|on hold|suspended|closed|unavailable)\b[^.\n]{0,80}?\buntil\s+/gi,
];
/** Scholarships, awards, councils and fundraisers carry dates that are not program windows. */
const OFF_TOPIC = /scholarship|\baward|\bgrant\b|fundrais|\bgala\b|\bcouncil\b|donat|\braffle|\bfellowship\b|\bboard\s+(?:of\s+)?(?:directors|trustees|members?)\b|\bboard\s+members?\b|sheriff|\bpolice\b|law enforcement|licensed clinicians|\bvaccin/i;
/** A "will open/reopen <time>" promise. The date is checked separately (hasUndatedFuture). */
const UNDATED_FUTURE_RE = /\b(?:will|to)\s+(?:be\s+)?(?:re)?open(?:ed)?\s+(?:for\s+[\w\s]{0,30}?)?(?:in|by|on|mid|early|late|around|beginning|starting|this|next|spring|summer|fall|winter|january|february|march|april|may|june|july|august|september|october|november|december)\b|\bopens?\s+(?:in|by|mid|early|late|around)\s+\w+|\bwill\s+be\s+accepted\s+(?:beginning|starting)\s+(?:in|on)\b/gi;

const PERIOD_LEADS: RegExp[] = [/\bapplication\s+(?:period|window)\s*(?:is|:|-|–|—)?\s*/gi];

const ROLLING_RULES: Rule[] = [
  { kind: "ROLLING", subtype: "phrase", re: /\brolling\s+(?:basis|admissions?|applications?)/gi },
  { kind: "ROLLING", subtype: "phrase", re: /\byear[- ]round\b/gi },
  { kind: "ROLLING", subtype: "phrase", re: /\baccept(?:ed|ing)?\s+(?:on\s+an?\s+)?ongoing/gi },
  { kind: "ROLLING", subtype: "phrase", re: /\bapply\s+(?:at\s+)?any\s?time\b/gi },
  { kind: "ROLLING", subtype: "phrase", re: /\bongoing\s+(?:basis|applications?)\b/gi },
];
const ROLLING_NEGATOR = /\b(?:not|no longer|isn['’]t|aren['’]t)\s+(?:on\s+an?\s+|a\s+)?$/i;

// ---------------------------------------------------------------- sentence helpers
function shiftYear(iso: string, delta: number): string {
  return `${Number(iso.slice(0, 4)) + delta}${iso.slice(4)}`;
}

export interface Span { start: number; end: number }

export function sentenceSpans(text: string): Span[] {
  const spans: Span[] = [];
  let start = 0;
  const re = /(?<=[.!?])\s+|\n+/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > start) spans.push({ start, end: m.index });
    start = m.index + m[0].length;
  }
  if (start < text.length) spans.push({ start, end: text.length });
  return spans;
}

function sentenceAt(spans: Span[], pos: number): Span {
  return spans.find((s) => pos >= s.start && pos < s.end) ?? spans[spans.length - 1] ?? { start: 0, end: 0 };
}

export function evidenceFor(text: string, spans: Span[], start: number, end: number): string {
  const s = sentenceAt(spans, start);
  let from = s.start, to = Math.max(s.end, Math.min(end, text.length));
  if (to - from > 200) {                       // long sentence: window around the phrase
    from = Math.max(s.start, start - 70);
    to = Math.min(s.end, from + 200);
  }
  return text.slice(from, to).replace(/\s+/g, " ").trim().slice(0, 200);
}

const INJECTION = /ignore (all|previous)|system prompt|you are (an?|the) (ai|assistant)|<\||\bassistant:|\bignore the above/i;
export function isInjection(s: string): boolean { return INJECTION.test(s); }

function inScope(text: string, start: number, end: number): boolean {
  return NOUN.test(text.slice(Math.max(0, start - SCOPE), Math.min(text.length, end + SCOPE)));
}

function staleSentence(text: string, spans: Span[], pos: number, fetchedOn: string): boolean {
  const s = sentenceAt(spans, pos);
  const years = [...text.slice(s.start, s.end).matchAll(/\b(20\d{2}|19\d{2})\b/g)].map((m) => Number(m[1]));
  return years.length > 0 && Math.max(...years) < Number(fetchedOn.slice(0, 4));
}

const SEASON_START: Record<string, string> = { spring: "01-01", summer: "06-01", fall: "09-01", autumn: "09-01" };
/** An "open" sentence about a cycle of the fetch year that is already under way: "Fall 2026 applications are now open"
 *  fetched in December 2026, or "the 2026 Junior Volunteer program" fetched from October on (a new cycle would name 2027). */
function pastCycleSentence(text: string, spans: Span[], pos: number, fetchedOn: string): boolean {
  const sp = sentenceAt(spans, pos);
  const sent = text.slice(sp.start, sp.end);
  const year = Number(fetchedOn.slice(0, 4));
  const years = [...sent.matchAll(/\b(20\d{2})\b/g)].map((m) => Number(m[1]));
  if (!years.length || Math.max(...years) !== year) return false;
  for (const m of sent.matchAll(/\b(spring|summer|fall|autumn)\s+(20\d{2})\b/gi)) {
    if (Number(m[2]) === year && `${year}-${SEASON_START[m[1].toLowerCase()]}` <= fetchedOn) return true;
  }
  return !/\b(?:spring|summer|fall|autumn|winter)\b/i.test(sent) && Number(fetchedOn.slice(5, 7)) >= 10;
}

/** Text of the current sentence before `pos` (for negation checks that must not cross sentences). */
function sentencePrefix(text: string, spans: Span[], pos: number, max = 40): string {
  const s = sentenceAt(spans, pos);
  return text.slice(Math.max(s.start, pos - max), pos);
}

/** "Applications are open March 26-April 1" says nothing about today when that dated window does not contain it
 *  (for a yearless window, its previous occurrence is checked too). Such a sentence is not an open signal. */
function datedWindowExcludesToday(text: string, spans: Span[], pos: number, fetchedOn: string): boolean {
  const sp = sentenceAt(spans, pos);
  const sent = text.slice(sp.start, sp.end);
  const ranges = parseDates(sent, fetchedOn).filter((d) => d.end);
  if (!ranges.length) return false;
  return ranges.every((d) => {
    const yearless = !/\b(?:19|20)\d{2}\b/.test(d.text);
    const inside = (a: string, b: string) => a <= fetchedOn && fetchedOn <= b;
    if (inside(d.iso, d.end!)) return false;
    if (yearless && inside(shiftYear(d.iso, -1), shiftYear(d.end!, -1))) return false;
    return true;
  });
}

// ---------------------------------------------------------------- main
export function findSignals(text: string, fetchedOn: string): Signal[] {
  const spans = sentenceSpans(text);
  const out: Signal[] = [];
  const push = (s: Signal): void => {
    if (!inScope(text, s.start, s.end)) return;
    if (staleSentence(text, spans, s.start, fetchedOn)) return;
    const sent = text.slice(sentenceAt(spans, s.start).start, sentenceAt(spans, s.start).end);
    if ((s.kind === "OPEN" || s.kind === "FUTURE") && OFF_TOPIC.test(sent)) return;
    if ((s.kind === "OPEN" || s.kind === "FUTURE") && s.subtype === "phrase" && pastCycleSentence(text, spans, s.start, fetchedOn)) return;
    if ((s.kind === "OPEN" || s.kind === "CLOSED") && CONDITIONAL_SENTENCE.test(sent)) return;
    out.push(s);
  };

  for (const rule of CLOSED_RULES) {
    for (const m of text.matchAll(rule.re)) {
      push({ kind: "CLOSED", subtype: rule.subtype, start: m.index!, end: m.index! + m[0].length, phrase: m[0] });
    }
  }

  for (const rule of OPEN_RULES) {
    for (const m of text.matchAll(rule.re)) {
      const prefix = sentencePrefix(text, spans, m.index!);
      if (NEGATOR.test(prefix) || HYPOTHETICAL.test(prefix) || FUTURE_TENSE.test(prefix)) continue;
      if (datedWindowExcludesToday(text, spans, m.index!, fetchedOn)) continue;
      // "Applications are open March 1st": a future date right after the phrase is an opening date, not "open now".
      const after = m.index! + m[0].length;
      const sentEnd = sentenceAt(spans, m.index!).end;
      const next = dateAtStart(text.slice(after, Math.max(after, sentEnd)).replace(/^\s*(?:on|starting|beginning|from)\b/i, (x) => " ".repeat(x.length)), fetchedOn, 12);
      if (next && !next.end && next.iso > fetchedOn) {
        if (isFutureWindow(next.iso, fetchedOn)) push({ kind: "FUTURE", subtype: "phrase", start: m.index!, end: after + next.index + next.text.length,
          phrase: text.slice(m.index!, after + next.index + next.text.length), opens_on: next.iso });
        continue;
      }
      push({ kind: "OPEN", subtype: "phrase", start: m.index!, end: m.index! + m[0].length, phrase: m[0] });
    }
  }

  for (const re of DEADLINE_LEADS) {
    for (const m of text.matchAll(re)) {
      const after = m.index! + m[0].length;
      const d = dateAtStart(text.slice(after), fetchedOn);
      if (!d || !isFutureWindow(d.iso, fetchedOn)) continue;
      const prefix = sentencePrefix(text, spans, m.index!);
      if (NEGATOR.test(prefix) || HYPOTHETICAL.test(prefix)) continue;
      push({ kind: "OPEN", subtype: "deadline", start: m.index!, end: after + d.index + d.text.length,
        phrase: text.slice(m.index!, after + d.index + d.text.length), closes_on: d.iso });
    }
  }

  for (const re of FUTURE_LEADS) {
    for (const m of text.matchAll(re)) {
      const after = m.index! + m[0].length;
      const d = dateAtStart(text.slice(after), fetchedOn);
      if (!d || !isFutureWindow(d.iso, fetchedOn)) continue;
      push({ kind: "FUTURE", subtype: "phrase", start: m.index!, end: after + d.index + d.text.length,
        phrase: text.slice(m.index!, after + d.index + d.text.length), opens_on: d.iso });
    }
  }

  for (const re of UNTIL_LEADS) {
    for (const m of text.matchAll(re)) {
      const after = m.index! + m[0].length;
      const d = dateAtStart(text.slice(after), fetchedOn);
      if (!d || !isFutureWindow(d.iso, fetchedOn)) continue;
      push({ kind: "FUTURE", subtype: "phrase", start: m.index!, end: after + d.index + d.text.length,
        phrase: text.slice(m.index!, after + d.index + d.text.length), opens_on: d.iso });
    }
  }

  for (const re of PERIOD_LEADS) {
    for (const m of text.matchAll(re)) {
      const after = m.index! + m[0].length;
      const d = parseDates(text.slice(after, after + 80), fetchedOn)[0];
      if (!d || d.index > 3 || !d.end) continue;
      const end = after + d.index + d.text.length;
      const phrase = text.slice(m.index!, end);
      if (d.end < d.iso) continue;
      // An explicitly dated period that has already ended (within the past year) is a closed cycle.
      if (/\b(?:19|20)\d{2}\b/.test(d.text) && d.end < fetchedOn && daysBetween(d.end, fetchedOn) <= 365) {
        push({ kind: "CLOSED", subtype: "closed", start: m.index!, end, phrase });
        continue;
      }
      if (!/\b(?:19|20)\d{2}\b/.test(d.text)) {
        // yearless range: forwardDate pushed it to its NEXT occurrence; check whether the previous one is running now
        const ps = shiftYear(d.iso, -1), pe = shiftYear(d.end, -1);
        if (ps <= fetchedOn && fetchedOn <= pe) {
          push({ kind: "OPEN", subtype: "period", start: m.index!, end, phrase, closes_on: pe });
          continue;
        }
      }
      if (d.iso > fetchedOn) {
        if (!isFutureWindow(d.iso, fetchedOn)) continue;
        push({ kind: "FUTURE", subtype: "period", start: m.index!, end, phrase, opens_on: d.iso, closes_on: d.end });
      } else if (d.end >= fetchedOn) {
        push({ kind: "OPEN", subtype: "period", start: m.index!, end, phrase, closes_on: d.end });
      }
    }
  }

  for (const rule of ROLLING_RULES) {
    for (const m of text.matchAll(rule.re)) {
      if (ROLLING_NEGATOR.test(sentencePrefix(text, spans, m.index!, 20))) continue;
      push({ kind: "ROLLING", subtype: "phrase", start: m.index!, end: m.index! + m[0].length, phrase: m[0] });
    }
  }

  return out.sort((a, b) => a.start - b.start);
}

/** True when the page promises a window ("will open mid January") that carries no parseable day. Used to stop a
 *  'closed' call: the program is closed today but a dated-less reopening is announced, which is not plain 'closed'. */
export function hasUndatedFuture(text: string, fetchedOn: string): boolean {
  const spans = sentenceSpans(text);
  for (const m of text.matchAll(UNDATED_FUTURE_RE)) {
    if (!inScope(text, m.index!, m.index! + m[0].length)) continue;
    if (staleSentence(text, spans, m.index!, fetchedOn)) continue;
    const sp = sentenceAt(spans, m.index!);
    const sent = text.slice(sp.start, sp.end);
    if (OFF_TOPIC.test(sent) || CONDITIONAL_SENTENCE.test(sent)) continue;
    if (parseDates(sent, fetchedOn).length) continue;
    return true;
  }
  return false;
}

const APPLY_INSTRUCTION = /\b(?:submit|complete|fill\s+(?:out|in))\s+(?:a|an|the|our|your)\s+(?:[\w-]+\s+){0,2}application\b|\bapply\s+(?:online|here|today)\b/gi;

/** True when the page tells the reader how to apply right now, in a sentence that is not itself a closed notice.
 *  A closure that sits next to a live application path is probably about one cohort, not the whole program. */
export function hasLiveApplyInstruction(text: string, fetchedOn: string, closed: Signal[]): boolean {
  const spans = sentenceSpans(text);
  const closedSpans = closed.map((c) => sentenceAt(spans, c.start));
  for (const m of text.matchAll(APPLY_INSTRUCTION)) {
    const sp = sentenceAt(spans, m.index!);
    if (closedSpans.some((c) => c.start === sp.start)) continue;
    if (staleSentence(text, spans, m.index!, fetchedOn)) continue;
    const sent = text.slice(sp.start, sp.end);
    if (CONDITIONAL_SENTENCE.test(sent) || OFF_TOPIC.test(sent)) continue;
    // A requirements bullet ("Submit a volunteer application with two letters of reference") describes
    // the process, not a live application path (utswmed.org, Dec 2026).
    if (REQUIREMENT_ITEM.test(sent)) continue;
    return true;
  }
  return false;
}
const REQUIREMENT_ITEM = /\bwith\s+(?:two|three|four|\d)\s+(?:letters?\s+of\s+)?references?\b|\bwith\s+(?:two|three|\d)\s+reference\s+letters?\b/i;
