// Writes the derived taxonomy columns and the facility candidates to the live DB.
//   npx tsx scripts/directory/apply-taxonomy.ts [--dry]     (--dry runs everything then ROLLBACK)
// Only NEW columns of public.opportunities are written. The updated_at trigger is disabled for the
// duration of each transaction so updated_at does not move. Idempotent: unchanged rows are skipped.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { SRC, sql, sqlFile } from "./lib.ts";
import { TAXONOMY_VERSION } from "./classify.ts";

const dry = process.argv.includes("--dry");
const derived = JSON.parse(readFileSync(path.join(SRC, "out/derived.json"), "utf8")) as any[];
const candidates = JSON.parse(readFileSync(path.join(SRC, "out/candidates.json"), "utf8")) as any[];
const tmp = path.join(SRC, "out/sql");
mkdirSync(tmp, { recursive: true });
const J = (v: unknown) => `$tx_json$${JSON.stringify(v)}$tx_json$::jsonb`;
const end = dry ? "ROLLBACK" : "COMMIT";
const chunk = <T,>(xs: T[], n: number) =>
  Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const stamped = () =>
  sql<{ n: string }>(`select count(*)::text n from public.opportunities where taxonomy_version = '${TAXONOMY_VERSION}'`)[0].n;

// ---- opportunities
const slim = derived.map((r) => ({
  id: r.id, category: r.category, tags: r.tags, state_code: r.state_code, city: r.city, system_key: r.system_key,
  ccn: r.ccn, hrsa_site_id: r.hrsa_site_id, category_source: r.category_source,
}));
const before = stamped();
let i = 0;
for (const part of chunk(slim, 3000)) {
  const f = path.join(tmp, `opps-${i++}.sql`);
  writeFileSync(
    f,
    `BEGIN;
ALTER TABLE public.opportunities DISABLE TRIGGER update_opportunities_updated_at;
UPDATE public.opportunities o SET
  category = x.category::public.facility_category, tags = x.tags, state_code = x.state_code, city = x.city,
  system_key = x.system_key, ccn = x.ccn, hrsa_site_id = x.hrsa_site_id, category_source = x.category_source,
  taxonomy_version = '${TAXONOMY_VERSION}'
FROM jsonb_to_recordset(${J(part)}) AS x(id uuid, category text, tags text[], state_code text, city text, system_key text, ccn text, hrsa_site_id text, category_source text)
WHERE o.id = x.id AND (o.category::text, o.tags, o.state_code::text, o.city, o.system_key, o.ccn, o.hrsa_site_id, o.category_source, o.taxonomy_version)
  IS DISTINCT FROM (x.category, x.tags, x.state_code, x.city, x.system_key, x.ccn, x.hrsa_site_id, x.category_source, '${TAXONOMY_VERSION}');
ALTER TABLE public.opportunities ENABLE TRIGGER update_opportunities_updated_at;
${end};`,
  );
  sqlFile(f);
}

// ---- candidates
i = 0;
for (const part of chunk(candidates, 2500)) {
  const f = path.join(tmp, `cand-${i++}.sql`);
  writeFileSync(
    f,
    `BEGIN;
INSERT INTO directory.facility_candidates
  (source, source_id, name, address, city, state_code, zip, latitude, longitude, coord_basis, phone, website, category, tags, extra, nearest_opportunity_id, nearest_distance_km, taxonomy_version, source_vintage)
SELECT x.source, x.source_id, x.name, x.address, x.city, x.state_code, x.zip, x.latitude, x.longitude, x.coord_basis, x.phone, x.website,
       x.category::public.facility_category, x.tags, coalesce(x.extra, '{}'::jsonb), x.nearest_opportunity_id, x.nearest_distance_km, '${TAXONOMY_VERSION}', '2026-11'
FROM jsonb_to_recordset(${J(part)}) AS x(source text, source_id text, name text, address text, city text, state_code text, zip text, latitude float8, longitude float8, coord_basis text, phone text, website text, category text, tags text[], extra jsonb, nearest_opportunity_id uuid, nearest_distance_km real)
ON CONFLICT (source, source_id) DO UPDATE SET
  name = EXCLUDED.name, address = EXCLUDED.address, city = EXCLUDED.city, state_code = EXCLUDED.state_code, zip = EXCLUDED.zip,
  latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude, coord_basis = EXCLUDED.coord_basis, phone = EXCLUDED.phone,
  category = EXCLUDED.category, tags = EXCLUDED.tags, extra = EXCLUDED.extra, nearest_opportunity_id = EXCLUDED.nearest_opportunity_id,
  nearest_distance_km = EXCLUDED.nearest_distance_km, taxonomy_version = EXCLUDED.taxonomy_version;
${end};`,
  );
  sqlFile(f);
}

if (!dry) {
  const summary = JSON.parse(readFileSync(path.join(SRC, "out/summary.json"), "utf8"));
  const f = path.join(tmp, "run.sql");
  writeFileSync(f, `INSERT INTO directory.taxonomy_runs(taxonomy_version, summary) VALUES ('${TAXONOMY_VERSION}', ${J(summary)});`);
  sqlFile(f);
}
console.log(
  `${dry ? "DRY RUN (rolled back)" : "applied"}: rows stamped ${TAXONOMY_VERSION} before=${before} after=${stamped()}; candidates in payload=${candidates.length}`,
);
