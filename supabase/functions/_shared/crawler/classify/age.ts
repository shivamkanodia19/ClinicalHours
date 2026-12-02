// GENERATED COPY of crawler/src/classify/age.ts by scripts/sync-check-listing.mjs. Do not edit; change the crawler file and re-run the script.
// Minimum-age extraction. Conservative: a value is only reported when exactly one distinct age (13-21) appears.
const PATTERNS: RegExp[] = [
  /\b(?:must be|at least|minimum age(?: of)?|ages?)\s*(?:of\s*)?(\d{2})(?:\s*years?)?(?:\s*(?:old|or older|of age))?/gi,
  /\b(\d{2})\s*(?:years?(?:\s*of\s*age)?|yrs?)\s*(?:old\s*)?(?:or older|and older|or above|and up|of age)/gi,
];

export interface AgeResult { min_age: number | null; values: number[] }

export function extractAge(text: string): AgeResult {
  const seen = new Set<number>();
  for (const re of PATTERNS) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const n = Number(m[1]);
      if (n >= 13 && n <= 21) seen.add(n);
    }
  }
  const values = [...seen].sort((a, b) => a - b);
  return { min_age: values.length === 1 ? values[0] : null, values };
}
