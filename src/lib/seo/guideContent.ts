/**
 * Client-side guide registry (Vite only: uses import.meta.glob).
 * The prerender script reads the same markdown files from disk via ./guides.ts.
 */
import { parseGuide, type Guide } from "./guides";

const files = import.meta.glob("/src/content/guides/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

export const GUIDES: Guide[] = Object.entries(files)
  .map(([path, raw]) => parseGuide(raw, path.split("/").pop()!.replace(/\.md$/, "")))
  .sort((a, b) => a.title.localeCompare(b.title));

export const GUIDE_BY_SLUG: Record<string, Guide> = Object.fromEntries(GUIDES.map((g) => [g.slug, g]));

/** Explicit related guides first, then fill from the same category. */
export function relatedGuides(guide: Guide, n = 3): Guide[] {
  const out: Guide[] = [];
  for (const slug of guide.related) {
    const g = GUIDE_BY_SLUG[slug];
    if (g && g.slug !== guide.slug && !out.includes(g)) out.push(g);
  }
  for (const g of GUIDES) {
    if (out.length >= n) break;
    if (g.slug !== guide.slug && !out.includes(g) && g.category && g.category === guide.category) out.push(g);
  }
  for (const g of GUIDES) {
    if (out.length >= n) break;
    if (g.slug !== guide.slug && !out.includes(g)) out.push(g);
  }
  return out.slice(0, n);
}
