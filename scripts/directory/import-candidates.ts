// Verifies directory.facility_candidates and imports the accepted rows into public.opportunities.
//   npx tsx scripts/directory/import-candidates.ts --plan            build + report only (writes .data-src/import/plan.json)
//   npx tsx scripts/directory/import-candidates.ts --dry             run every batch inside BEGIN ... ROLLBACK
//   npx tsx scripts/directory/import-candidates.ts --apply           commit, one transaction per batch (<= 2,000 rows)
// Rules: docs/directory/expansion.md. Existing rows are never updated; new rows carry source, external_id,
// import_batch and imported_at, so a batch is removed with DELETE ... WHERE import_batch = '<id>'.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  PROJECT_REF, SRC, STATE_SET, haversineKm, nameScore, nameTokens, normCity, normName, normalizeHost, readCsv, sql, systemKey, title,
} from "./lib.ts";
import { TAXONOMY_VERSION } from "./classify.ts";
import {
  IMPORT_TYPE, cleanWebsite, hasStreetAddress, hrsaDisplayName, hrsaExclusion, makeSlug, niceAddress, niceCity, niceName, phoneFmt,
  stripLegal,
} from "./import-rules.ts";

const MODE = process.argv.includes("--apply") ? "apply" : process.argv.includes("--dry") ? "dry" : "plan";
const ONLY = process.argv.find((a) => a.startsWith("--source="))?.slice(9);
const BATCH_DATE = process.env.IMPORT_DATE ?? new Date().toISOString().slice(0, 10);
const BATCH_SIZE = 2000;
const NEAR_KM = 0.3 * 1.609344;
const OUT = path.join(SRC, "import");
mkdirSync(OUT, { recursive: true });

interface Cand {
  id: string; source: string; source_id: string; name: string; address: string | null; city: string; state_code: string; zip: string | null;
  latitude: number | null; longitude: number | null; coord_basis: string | null; phone: string | null; category: string; tags: string[]; extra: any;
}
interface Opp { id: string; name: string; type: string; city: string | null; state_code: string | null; lat: number | null; lon: number | null; ccn: string | null; hrsa_site_id: string | null; slug: string | null; tags: string[] | null; website_host: string | null }
interface Row {
  source: string; external_id: string; cand_id: string; name: string; type: string; location: string; address: string | null; latitude: number | null; longitude: number | null;
  phone: string | null; website: string | null; description: string; slug: string; category: string; tags: string[]; state_code: string; city: string;
  system_key: string | null; ccn: string | null; hrsa_site_id: string | null; coord_basis: string | null;
}

// ------------------------------------------------------------------------------------------- load
const cands = sql<Cand>(
  `select id::text, source, source_id, name, address, city, state_code::text, zip, latitude, longitude, coord_basis, phone, category::text, tags, extra
   from directory.facility_candidates where review_status = 'pending' order by source, source_id`,
).filter((c) => !ONLY || c.source === ONLY);
const opps = sql<Opp>(
  `select id::text, name, type::text, city, state_code::text, latitude::float8 lat, longitude::float8 lon, ccn, hrsa_site_id, slug, tags, website_host from public.opportunities`,
);
const taken = new Set(opps.map((o) => o.slug).filter(Boolean) as string[]);
const placeCentroid = new Map(
  sql<{ name_lower: string; state_code: string; lat: number; lng: number }>(`select name_lower, state_code::text, lat, lng from directory.place_centroids`)
    .map((p) => [`${p.state_code}|${p.name_lower}`, [p.lat, p.lng] as [number, number]]),
);
const hrsaCsv = new Map(readCsv(path.join(SRC, "hrsa/sites.csv")).map((r) => [r["BPHC Assigned Number"], r]));
const hospiceCsv = new Map(readCsv(path.join(SRC, "cms/hospice_general.csv")).map((r) => [r["CMS Certification Number (CCN)"], r]));
const vhaRows = new Map<string, any>();
{
  const { readFileSync } = await import("node:fs");
  for (const f of JSON.parse(readFileSync(path.join(SRC, "va/vha.json"), "utf8")).features as any[]) vhaRows.set(String(f.attributes.STA_NO), f.attributes);
}

// ------------------------------------------------------------------------------------------- existing-row indexes
const oppTokens = opps.map((o) => nameTokens(o.name));
const byKey = new Map<string, number[]>();
opps.forEach((o, i) => {
  const k = `${o.state_code}|${normCity(o.city)}|${normName(o.name)}`;
  (byKey.get(k) ?? byKey.set(k, []).get(k)!).push(i);
});
const byCcn = new Map(opps.filter((o) => o.ccn).map((o) => [o.ccn!, o]));
const byHrsa = new Map(opps.filter((o) => o.hrsa_site_id).map((o) => [o.hrsa_site_id!, o]));

const drops: Record<string, number> = {};
const dropSamples: Record<string, string[]> = {};
const drop = (src: string, reason: string, c: Cand, detail = "") => {
  const k = `${src}:${reason}`;
  drops[k] = (drops[k] ?? 0) + 1;
  (dropSamples[k] ??= []).length < 12 && dropSamples[k].push(`${c.source_id} | ${c.name} | ${c.city}, ${c.state_code}${detail ? " | " + detail : ""}`);
  rejected.push({ source: c.source, source_id: c.source_id, reason });
};
const rejected: { source: string; source_id: string; reason: string }[] = [];

function nearExisting(c: Cand, lat: number, lon: number, simMin: number): { o: Opp; km: number; sim: number } | null {
  const ct = new Set(nameTokens(c.city));
  const t = nameTokens(c.name);
  let best: { o: Opp; km: number; sim: number } | null = null;
  for (let i = 0; i < opps.length; i++) {
    const o = opps[i];
    if (o.lat == null || o.lon == null || Math.abs(o.lat - lat) > 0.01 || Math.abs(o.lon - lon) > 0.014) continue;
    const km = haversineKm(lat, lon, o.lat, o.lon);
    if (km >= NEAR_KM) continue;
    const exact = normName(c.name) === normName(o.name);
    const sim = exact ? 1 : nameScore(t, oppTokens[i], ct);
    if (sim >= simMin && (!best || sim > best.sim)) best = { o, km, sim };
  }
  return best;
}

// ------------------------------------------------------------------------------------------- per-source rules
const kept: Row[] = [];
const seenWithin = new Map<string, string>();
const normAddr = (a: string | null) => (a ?? "").toLowerCase().replace(/\b(suite|ste|unit|bldg|building|floor|fl|room|rm|#)\b.*$/, "").replace(/[^a-z0-9]/g, "");
const stats: Record<string, number> = {};
const inc = (k: string) => (stats[k] = (stats[k] ?? 0) + 1);

function common(c: Cand, src: string): { city: string; state: string; lat: number; lon: number; basis: string } | null {
  const city = niceCity(c.city);
  if (!city) return (drop(src, "no_city", c), null);
  if (!STATE_SET.has(c.state_code)) return (drop(src, "state_outside_scope", c), null);
  let lat = c.latitude, lon = c.longitude, basis = c.coord_basis ?? "source";
  if (lat == null || lon == null) {
    const pc = placeCentroid.get(`${c.state_code}|${normCity(city)}`) ?? placeCentroid.get(`${c.state_code}|${city.toLowerCase()}`);
    if (pc) { [lat, lon] = pc; basis = "place_centroid"; inc(`${src}:geocoded_from_place_centroid`); }
  }
  if (lat == null || lon == null) return (drop(src, "no_coordinates", c), null);
  if (lat < 13 || lat > 72 || !(lon < -64 || lon > 144)) return (drop(src, "coordinates_out_of_range", c), null);
  return { city, state: c.state_code, lat, lon, basis };
}

for (const c of cands) {
  const src = c.source;
  const g = common(c, src);
  if (!g) continue;
  const addr = niceAddress(c.address);
  let name = niceName(c.name);
  let website: string | null = null;
  let description = "";
  let ccn: string | null = null, hrsaId: string | null = null, tags: string[] = [], category = c.category, type: string = IMPORT_TYPE[c.category as keyof typeof IMPORT_TYPE] ?? "clinic";

  if (src === "cms_hospice") {
    if (!hasStreetAddress(addr)) { drop(src, "no_street_address", c, String(c.address)); continue; }
    ccn = c.source_id;
    if (byCcn.has(ccn)) { drop(src, "dup_existing_ccn", c, byCcn.get(ccn)!.name); continue; }
    const csv = hospiceCsv.get(c.source_id);
    if (!csv) { drop(src, "not_in_cms_file", c); continue; }
    tags = ["medicare_volunteer_program"];
    description = `Medicare-certified hospice in ${g.city}, ${g.state}. Hospices are required to involve volunteers in patient care.`;
  } else if (src === "hrsa_health_center") {
    const csv = hrsaCsv.get(c.source_id);
    if (!csv) { drop(src, "not_in_hrsa_file", c); continue; }
    const hoursRaw = parseFloat(csv["Operating Hours per Week"]);
    const why = hrsaExclusion({
      locType: csv["Health Center Location Type Description"], setting: csv["Health Center Service Delivery Site Location Setting Description"],
      calendar: csv["Health Center Operating Calendar"], hours: Number.isFinite(hoursRaw) ? hoursRaw : null, name: c.name, address: addr,
    });
    if (why) { drop(src, `excluded_${why}`, c); continue; }
    hrsaId = c.source_id;
    if (byHrsa.has(hrsaId)) { drop(src, "dup_existing_hrsa_site_id", c, byHrsa.get(hrsaId)!.name); continue; }
    const org = c.extra?.org ? niceName(title(String(c.extra.org))) : null;
    name = hrsaDisplayName(c.name, org);
    website = cleanWebsite(csv["Site Web Address"]);
    if (website) inc(`${src}:with_website`);
    const lookAlike = /look-alike/i.test(String(c.extra?.type));
    description = `${lookAlike ? "Federally designated community health center look-alike site" : "Federally funded community health center site"}${org ? ` operated by ${stripLegal(org)}` : ""} in ${g.city}, ${g.state}.`;
  } else if (src === "va_facility") {
    const a = vhaRows.get(c.source_id);
    name = niceName(c.name).replace(/\bVa\b/g, "VA");
    category = c.extra?.kind === "HCC" || /\b(clinic|outpatient)\b/i.test(name) ? "clinic" : "hospital";
    type = category === "clinic" ? "clinic" : "hospital";
    tags = ["va"];
    description = `Veterans Health Administration ${category === "clinic" ? "health care center" : "facility"} in ${g.city}, ${g.state}. VA facilities run a Voluntary Service program for volunteers.`;
    void a;
  } else { drop(src, "unknown_source", c); continue; }

  if (name.length < 3 || name.length > 200) { drop(src, "bad_name_length", c); continue; }

  // ---- dedupe against existing opportunities
  const k = `${g.state}|${normCity(g.city)}|${normName(name)}`;
  const k2 = `${g.state}|${normCity(g.city)}|${normName(c.name)}`;
  const hit = byKey.get(k)?.[0] ?? byKey.get(k2)?.[0];
  if (hit != null) { drop(src, "dup_existing_name_city", c, opps[hit].name); continue; }
  const near = nearExisting(c, g.lat, g.lon, src === "va_facility" ? 0.4 : 0.5);
  if (near) { drop(src, "dup_existing_near_similar_name", c, `${near.o.name} ${(near.km / 1.609).toFixed(2)}mi sim=${near.sim.toFixed(2)}`); continue; }
  if (src === "va_facility") {
    // a VA campus is one facility: any VA-tagged or VA-named row within 1 km is the same site
    let same: Opp | null = null;
    for (const o of opps) {
      if (o.lat == null || o.lon == null || Math.abs(o.lat - g.lat) > 0.02 || Math.abs(o.lon - g.lon) > 0.03) continue;
      if (haversineKm(g.lat, g.lon, o.lat, o.lon) < 1 && (o.tags?.includes("va") || /\bva\b|veterans?\b/i.test(o.name))) { same = o; break; }
    }
    if (same) { drop(src, "dup_existing_va_same_campus", c, same.name); continue; }
  }

  // ---- dedupe within candidates: same organisation at the same address
  const orgKey = src === "hrsa_health_center" ? String(c.extra?.health_center_number ?? "") : normName(name);
  const wk = `${src}|${orgKey}|${normAddr(addr)}|${c.zip ?? ""}`;
  if (addr && seenWithin.has(wk)) { drop(src, "dup_within_candidates_same_org_address", c, `same as ${seenWithin.get(wk)}`); continue; }
  if (addr) seenWithin.set(wk, c.source_id);
  // HRSA lists a grantee site and its look-alike twin under different health center numbers: same name + address is one site
  const nk = `${src}|name|${normName(name)}|${normAddr(addr)}|${g.state}|${normCity(g.city)}`;
  if (addr && seenWithin.has(nk)) { drop(src, "dup_within_candidates_same_name_address", c, `same as ${seenWithin.get(nk)}`); continue; }
  if (addr) seenWithin.set(nk, c.source_id);

  const slug = makeSlug(name, g.city, g.state, taken);
  taken.add(slug);
  kept.push({
    source: src, external_id: c.source_id, cand_id: c.id, name, type, location: `${g.city}, ${g.state}`, address: addr,
    latitude: +g.lat.toFixed(6), longitude: +g.lon.toFixed(6), phone: phoneFmt(c.phone), website, description, slug, category, tags,
    state_code: g.state, city: g.city, system_key: website ? systemKey(normalizeHost(website)) : null, ccn, hrsa_site_id: hrsaId, coord_basis: g.basis,
  });
}

// ------------------------------------------------------------------------------------------- report
const by = (xs: Row[], f: (r: Row) => string) => xs.reduce<Record<string, number>>((m, r) => ((m[f(r)] = (m[f(r)] ?? 0) + 1), m), {});
const summary = {
  mode: MODE, candidates_in: cands.length, kept: kept.length, dropped: rejected.length,
  by_source_in: by(cands as any, (r: any) => r.source), by_source_kept: by(kept, (r) => r.source), by_category: by(kept, (r) => r.category), by_type: by(kept, (r) => r.type),
  states: Object.keys(by(kept, (r) => r.state_code)).length, with_website: kept.filter((r) => r.website).length, with_phone: kept.filter((r) => r.phone).length,
  with_address: kept.filter((r) => r.address).length, drops, extra_stats: stats,
};
writeFileSync(path.join(OUT, "plan.json"), JSON.stringify({ summary, rows: kept }));
writeFileSync(path.join(OUT, "drops.json"), JSON.stringify({ drops, samples: dropSamples, rejected }));
console.log(JSON.stringify(summary, null, 2));
if (MODE === "plan") process.exit(0);

// ------------------------------------------------------------------------------------------- write
const J = (v: unknown) => `$imp_json$${JSON.stringify(v)}$imp_json$::jsonb`;
const run = (file: string) =>
  execFileSync("supabase", ["db", "query", "--linked", "--project-ref", PROJECT_REF, "-f", file], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
const end = MODE === "dry" ? "ROLLBACK" : "COMMIT";
const sources = [...new Set(kept.map((r) => r.source))];
const batches: { id: string; rows: Row[] }[] = [];
for (const s of sources) {
  const rows = kept.filter((r) => r.source === s);
  for (let i = 0; i * BATCH_SIZE < rows.length; i++) batches.push({ id: `expansion-${BATCH_DATE}-${s}-${String(i + 1).padStart(2, "0")}`, rows: rows.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE) });
}
const results: any[] = [];
for (const b of batches) {
  const slim = b.rows.map(({ cand_id, coord_basis, ...r }) => r);
  const file = path.join(OUT, `${b.id}.sql`);
  writeFileSync(file, `BEGIN;
SET LOCAL statement_timeout = '120s';
WITH ins AS (
  INSERT INTO public.opportunities (name, type, location, address, latitude, longitude, hours_required, acceptance_likelihood, phone, website, requirements, description,
    source, external_id, country_code, slug, category, tags, state_code, city, system_key, ccn, hrsa_site_id, category_source, taxonomy_version, import_batch, imported_at)
  SELECT x.name, x.type::public.opportunity_type, x.location, x.address, x.latitude, x.longitude, 'Varies', 'medium'::public.acceptance_likelihood, x.phone, x.website, '{}'::text[], x.description,
    x.source, x.external_id, 'US', x.slug, x.category::public.facility_category, x.tags, x.state_code, x.city, x.system_key, x.ccn, x.hrsa_site_id, 'expansion_import', '${TAXONOMY_VERSION}', '${b.id}', now()
  FROM jsonb_to_recordset(${J(slim)}) AS x(name text, type text, location text, address text, latitude numeric, longitude numeric, phone text, website text, description text,
    source text, external_id text, slug text, category text, tags text[], state_code text, city text, system_key text, ccn text, hrsa_site_id text)
  ON CONFLICT (source, external_id) DO NOTHING
  RETURNING source, external_id
), mark AS (
  UPDATE directory.facility_candidates fc SET review_status = 'accepted', extra = fc.extra || jsonb_build_object('import_batch', '${b.id}')
  FROM ins WHERE fc.source = ins.source AND fc.source_id = ins.external_id RETURNING 1
)
SELECT (SELECT count(*) FROM ins) AS inserted, (SELECT count(*) FROM mark) AS marked,
  (SELECT count(*) FROM public.opportunities WHERE import_batch = '${b.id}' AND (latitude IS NULL OR state_code IS NULL OR slug IS NULL)) AS missing_core;
${end};
`);
  const out = run(file);
  const m = out.match(/"inserted":\s*(\d+)[\s\S]*?"marked":\s*(\d+)|"marked":\s*(\d+)[\s\S]*?"inserted":\s*(\d+)/);
  const parsed = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1)).rows?.[0];
  results.push({ batch: b.id, rows: b.rows.length, ...parsed, mode: MODE });
  console.log(JSON.stringify(results[results.length - 1]));
  void m;
}
if (MODE === "apply") {
  // record why each dropped candidate was not imported (internal table only)
  const bySrc = new Map<string, { source: string; source_id: string; reason: string }[]>();
  for (const r of rejected) (bySrc.get(r.reason) ?? bySrc.set(r.reason, []).get(r.reason)!).push(r);
  const stmts = ["BEGIN;"];
  for (const [reason, rs] of bySrc)
    for (let i = 0; i < rs.length; i += 3000)
      stmts.push(`UPDATE directory.facility_candidates fc SET review_status = 'rejected', extra = fc.extra || jsonb_build_object('reject_reason', '${reason.replace(/[^a-z0-9_]/g, "_")}') FROM jsonb_to_recordset(${J(rs.slice(i, i + 3000))}) x(source text, source_id text) WHERE fc.source = x.source AND fc.source_id = x.source_id AND fc.review_status = 'pending';`);
  stmts.push("COMMIT;");
  const f = path.join(OUT, "mark-rejected.sql");
  writeFileSync(f, stmts.join("\n"));
  run(f);
}
writeFileSync(path.join(OUT, `result-${MODE}.json`), JSON.stringify({ summary, results }, null, 2));
