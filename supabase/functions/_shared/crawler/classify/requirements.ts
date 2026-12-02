// GENERATED COPY of crawler/src/classify/requirements.ts by scripts/sync-check-listing.mjs. Do not edit; change the crawler file and re-run the script.
// Deterministic extraction of what a volunteer program asks of applicants (age, time commitment, references,
// screening, immunizations, fees) from a page's main text. Pure: no network, no LLM. Every field is only set
// when the page states it; absence means "not stated", never "not required".

export interface Requirements {
  ages: number[];            // ages named in an age requirement ("at least 16", "18 years of age or older")
  hours: string | null;      // total commitment phrase, e.g. "minimum of 50 hours of volunteer service within a 12-month time frame"
  shift: string | null;      // schedule phrase, e.g. "one 2-4 hour shift each week"
  references: number | null; // number of references or letters asked for (1 when a count is not given)
  screening: string[];       // background_check | drug_screen | tb_test | interview | orientation | health_screening
  immunizations: string[];   // flu | mmr | varicella | hepatitis_b | tdap | covid
  fee: string | null;        // e.g. "$25 application fee"
}

const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
const num = (s: string) => WORD_NUM[s.toLowerCase()] ?? Number(s);
const clip = (s: string, n = 120) => {
  const t = s.replace(/\s+/g, " ").trim().replace(/[\s,:(]+$/, "");
  return t.length <= n ? t : t.slice(0, n).replace(/\s+\S*$/, "");   // never end mid-word
};

const AGE_RULES: RegExp[] = [
  /\b(?:at\s+least|minimum\s+(?:age\s+)?(?:of\s+)?|must\s+be|ages?)\s+(1[3-9]|2[01])\b(?!\s*(?:hours?|weeks?|months?|days?|%))/gi,
  /\b(1[3-9]|2[01])\s*(?:years?\s+(?:of\s+age|old)\s+)?(?:or|and)\s+(?:older|over|up)\b/gi,
  /\b(1[3-9]|2[01])\s*\+\s*(?:years?|only)?\b/gi,
  /\bages?\s+(1[3-9]|2[01])\s*(?:-|–|to|through)\s*(?:1[3-9]|2[0-6])\b/gi,
];

const HOURS = /\b(?:(?:a\s+)?minimum\s+(?:of\s+)?|at\s+least\s+|commit(?:ment)?\s+(?:of\s+|to\s+)?(?:volunteering\s+)?)(\d{1,3})\s*(?:volunteer\s+)?hours?\b[^.\n;]{0,60}/i;
const HOURS_PER = /\b(\d{1,3})\s*(?:volunteer\s+)?hours?\s+(?:of\s+service\s+)?(?:per|a|each|every|within|over)\s+(?:a\s+|the\s+)?(?:\d{1,2}[- ]month\s+)?(?:week|month|year|semester|summer|session|period|time\s*frame|12[- ]months?)\b[^.\n;]{0,30}/i;
const SHIFT = /\b(?:(?:one|two|1|2)\s+)?\d(?:\.\d)?\s*(?:-|–|to)?\s*\d?\s*-?\s*hours?\s+shifts?\b[^.\n;,]{0,40}|\bshifts?\s+(?:are|of|last)\s+(?:\d\s*(?:-|–|to)\s*)?\d\s*hours?\b[^.\n;]{0,30}/i;
const REFS = /\b(one|two|three|four|1|2|3|4)\s+(?:professional\s+|personal\s+|non-family\s+)?(?:letters?\s+of\s+(?:reference|recommendation)|references?|reference\s+letters?|recommendation\s+letters?)\b/i;
const REFS_ANY = /\b(?:letters?\s+of\s+(?:reference|recommendation)|references?\s+(?:are\s+)?required|provide\s+(?:a\s+)?references?|submit\s+references?)\b/i;
const FEE = /\$\s?\d{1,3}(?:\.\d{2})?\s*(?:non-?refundable\s+)?(?:application|processing|background(?:\s+check)?|registration|badge|uniform)?\s*fee\b/i;

const SCREENING: [string, RegExp][] = [
  ["background_check", /\b(?:criminal\s+)?background\s+(?:check|screening|investigation)s?\b|\bcriminal\s+history\s+check\b/i],
  ["drug_screen", /\bdrug\s+(?:screen(?:ing)?|test(?:ing)?)\b/i],
  ["tb_test", /\b(?:tb|tuberculosis|ppd|quantiferon)\b/i],
  ["interview", /\binterviews?\b/i],
  ["orientation", /\borientations?\b/i],
  ["health_screening", /\b(?:health|medical)\s+(?:screening|clearance|assessment)\b|\boccupational\s+health\b|\bemployee\s+health\b/i],
];
const IMMUNIZATIONS: [string, RegExp][] = [
  ["flu", /\b(?:flu|influenza)\b/i],
  ["mmr", /\b(?:mmr|measles)\b/i],
  ["varicella", /\b(?:varicella|chicken\s*pox)\b/i],
  ["hepatitis_b", /\b(?:hepatitis\s+b|hep\s*b)\b/i],
  ["tdap", /\b(?:tdap|tetanus)\b/i],
  ["covid", /\bcovid(?:-?19)?\b/i],
];
// Immunization words only count in a sentence that talks about vaccines or proof (a page may mention flu season).
const VAX_CONTEXT = /\b(?:vaccin|immuni[sz]|shot|proof|titer|titre|series|documentation|record|screening|test)/i;

export function extractRequirements(text: string): Requirements | null {
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const ages = new Set<number>();
  for (const re of AGE_RULES) for (const m of text.matchAll(re)) {
    const ctx = text.slice(Math.max(0, m.index! - 40), m.index! + m[0].length + 40);
    if (/\b(?:age|old|years?|older|over|teen|student|volunteer|must\s+be|at\s+least)\b/i.test(ctx)) ages.add(Number(m[1]));
  }

  const hm = text.match(HOURS) ?? text.match(HOURS_PER);
  const hours = hm && /hour/i.test(hm[0]) && !/\bshift\b/i.test(hm[0].slice(0, 30)) ? clip(hm[0]) : null;
  const sm = text.match(SHIFT);
  const shift = sm ? clip(sm[0], 90) : null;

  const rm = text.match(REFS);
  const references = rm ? num(rm[1]) : REFS_ANY.test(text) ? 1 : null;

  const screening = SCREENING.filter(([, re]) => re.test(text)).map(([k]) => k);
  const immunizations = IMMUNIZATIONS
    .filter(([, re]) => sentences.some((s) => re.test(s) && VAX_CONTEXT.test(s)))
    .map(([k]) => k);
  const fm = text.match(FEE);
  const fee = fm ? clip(fm[0], 60) : null;

  const r: Requirements = { ages: [...ages].sort((a, b) => a - b), hours, shift, references, screening, immunizations, fee };
  const empty = !r.ages.length && !r.hours && !r.shift && r.references === null && !r.screening.length && !r.immunizations.length && !r.fee;
  return empty ? null : r;
}
