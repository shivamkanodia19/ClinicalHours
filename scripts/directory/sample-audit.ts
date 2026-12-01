// Draws a reproducible random sample of N derived rows for hand labelling.
//   npx tsx scripts/directory/sample-audit.ts [N=200] [seed=42]  -> prints TSV
// Deterministic (mulberry32 over the id-sorted rows), so the same sample comes back after a rule change.
import { readFileSync } from "node:fs";
import path from "node:path";
import { SRC } from "./lib.ts";

const n = Number(process.argv[2] ?? 200);
let seed = Number(process.argv[3] ?? 42) >>> 0;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const opps = new Map<string, any>((JSON.parse(readFileSync(path.join(SRC, "db/opps.json"), "utf8")) as any[]).map((o) => [o.id, o]));
const rows = (JSON.parse(readFileSync(path.join(SRC, "out/derived.json"), "utf8")) as any[]).sort((a, b) => (a.id < b.id ? -1 : 1));
const idx = rows.map((_, i) => i);
for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
console.log(["#", "name", "legacy", "location", "host", "->category", "source", "state", "city", "tags"].join("\t"));
idx.slice(0, n).forEach((k, i) => {
  const r = rows[k], o = opps.get(r.id);
  const host = (o.website ?? "").replace(/^https?:\/\//, "").split("/")[0];
  console.log([i + 1, o.name, o.type, o.location, host, r.category, r.category_source, r.state_code, r.city, (r.tags ?? []).join(",")].join("\t"));
});
