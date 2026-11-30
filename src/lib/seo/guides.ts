/**
 * Guide markdown parsing (frontmatter + body). Runtime-agnostic: used by the client
 * (via ./guideContent.ts, which loads files with import.meta.glob) and by the
 * build-time prerender (which reads src/content/guides/*.md from disk).
 *
 * Frontmatter is a tiny YAML subset:
 *   ---
 *   title: "How to get clinical hours"
 *   description: "..."
 *   slug: how-to-get-clinical-hours
 *   updated: 2026-11-29
 *   summary: "40–60 word answer shown at the top"
 *   related: [slug-a, slug-b]
 *   faqs:
 *     - q: "Question?"
 *       a: "Answer."
 *   ---
 */
import type { Faq } from "./jsonld";

export interface GuideMeta {
  slug: string;
  title: string;
  description: string;
  updated: string;
  summary: string;
  category?: string;
  related: string[];
  faqs: Faq[];
}

export interface Guide extends GuideMeta {
  body: string;
}

function unquote(v: string): string {
  const t = v.trim();
  if (t.startsWith('"') && t.endsWith('"')) {
    try {
      return JSON.parse(t) as string;
    } catch {
      return t.slice(1, -1);
    }
  }
  if (t.startsWith("'") && t.endsWith("'")) return t.slice(1, -1).replace(/''/g, "'");
  return t;
}

function parseList(v: string): string[] {
  const t = v.trim();
  if (!t.startsWith("[") || !t.endsWith("]")) return [];
  return t
    .slice(1, -1)
    .split(",")
    .map((x) => unquote(x))
    .filter(Boolean);
}

export function parseGuide(raw: string, fallbackSlug = ""): Guide {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const fm = m ? m[1] : "";
  const body = (m ? m[2] : text).trim();

  const meta: Record<string, string> = {};
  const faqs: Faq[] = [];
  let related: string[] = [];
  let inFaqs = false;
  let current: Partial<Faq> | null = null;

  for (const line of fm.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (inFaqs && /^\s+/.test(line)) {
      const item = line.match(/^\s*-\s*q:\s*(.*)$/);
      if (item) {
        if (current?.q && current.a) faqs.push(current as Faq);
        current = { q: unquote(item[1]) };
        continue;
      }
      const ans = line.match(/^\s*a:\s*(.*)$/);
      if (ans && current) {
        current.a = unquote(ans[1]);
        continue;
      }
      continue;
    }
    inFaqs = false;
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (!kv) continue;
    const [, key, value] = kv;
    if (key === "faqs") {
      inFaqs = true;
      continue;
    }
    if (key === "related") {
      related = parseList(value);
      continue;
    }
    meta[key] = unquote(value);
  }
  if (current?.q && current.a) faqs.push(current as Faq);

  return {
    slug: meta.slug || fallbackSlug,
    title: meta.title || fallbackSlug,
    description: meta.description || "",
    updated: meta.updated || "",
    summary: meta.summary || "",
    category: meta.category || undefined,
    related,
    faqs,
    body,
  };
}

/** "2026-11-29" → "November 29, 2026" (UTC, locale-stable for prerender/client parity). */
export function formatGuideDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

/** Rough reading time in minutes. */
export function readingMinutes(body: string): number {
  const words = body.split(/\s+/).filter(Boolean).length;
  return Math.max(2, Math.round(words / 220));
}

export function guidePath(slug: string): string {
  return `/guides/${slug}`;
}

export const GUIDE_CATEGORY_ORDER = [
  "Getting started",
  "Hours & applications",
  "Roles & jobs",
  "Places to volunteer",
  "Pre-PA & pre-nursing",
];
