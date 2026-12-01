// Post-import verification: invariants, read-API smoke test, and a random 50-row hand check against the federal source files.
//   npx tsx scripts/directory/verify-import.ts [--n=50]
import { readFileSync } from "node:fs";
import path from "node:path";
import { SRC, haversineKm, normName, readCsv, sql } from "./lib.ts";

const N = Number(process.argv.find((a) => a.startsWith("--n="))?.slice(4) ?? 50);
const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
const out: Record<string, unknown> = {};

// ---- invariants
out.invariants = sql(`
  select count(*)::int total, count(import_batch)::int imported, count(distinct slug)::int distinct_slugs,
    count(*) filter (where import_batch is not null and (latitude is null or longitude is null or state_code is null or city is null or category is null or slug is null))::int imported_missing_core,
    count(*) filter (where import_batch is not null and website is not null and website !~* '^https?://')::int bad_website,
    count(*) filter (where slug !~ '^[a-z0-9-]{3,120}$')::int bad_slug
  from public.opportunities`)[0];
out.by_category_state = sql(`select category::text, count(*)::int n, count(distinct state_code)::int states from public.opportunities where import_batch is not null group by 1 order by 2 desc`);
out.by_batch = sql(`select import_batch, count(*)::int n from public.opportunities where import_batch is not null group by 1 order by 1`);
out.max_updated_at_existing = sql(`select max(updated_at)::text m from public.opportunities where import_batch is null`)[0];

// ---- read API: new rows must be findable
const probes: [string, string, string, string][] = [
  ["hospice", "TX", "Houston", "hospice"], ["community_health_center", "IL", "Chicago", "community_health_center"], ["community_health_center", "CA", "Fresno", "community_health_center"],
  ["hospice", "AZ", "Phoenix", "hospice"], ["community_health_center", "NC", "Charlotte", "community_health_center"],
];
out.read_api = probes.map(([cat, st, city]) => {
  const r = sql<{ r: any }>(`select public.mcp_search_opportunities(p_state=>'${st}', p_city=>'${city}', p_categories=>array['${cat}']::public.facility_category[], p_limit=>5) r`)[0].r;
  return { cat, city: `${city}, ${st}`, total: r.total, sample: r.results.slice(0, 3).map((x: any) => `${x.name} (${x.category})`) };
});

// ---- 50-row sample vs source
const rows = sql<any>(`select name, location, address, phone, website, latitude::float8 lat, longitude::float8 lon, source, external_id, city, state_code::text st, category::text cat, tags, ccn, hrsa_site_id, slug, description
  from public.opportunities where import_batch is not null order by md5(external_id || '${process.env.SAMPLE_SEED ?? "seed1"}') limit ${N}`);
const hospice = new Map(readCsv(path.join(SRC, "cms/hospice_general.csv")).map((r) => [r["CMS Certification Number (CCN)"], r]));
const hrsa = new Map(readCsv(path.join(SRC, "hrsa/sites.csv")).map((r) => [r["BPHC Assigned Number"], r]));
const vha = new Map((JSON.parse(readFileSync(path.join(SRC, "va/vha.json"), "utf8")).features as any[]).map((f) => [String(f.attributes.STA_NO), f.attributes]));
const zips = new Map(sql<{ zip: string; lat: number; lng: number }>(`select zip, lat, lng from directory.zip_centroids`).map((z) => [z.zip, z]));
const eq = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").toLowerCase().replace(/[^a-z0-9]/g, "") === (b ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

let fieldsChecked = 0, fieldsOk = 0, rowsOk = 0;
const problems: string[] = [];
for (const r of rows) {
  const checks: [string, boolean][] = [];
  if (r.source === "cms_hospice") {
    const s = hospice.get(r.external_id);
    if (!s) { problems.push(`${r.external_id}: not in CMS file`); continue; }
    checks.push(["name", eq(r.name, s["Facility Name"])], ["address", eq(r.address, s["Address Line 1"])], ["city", eq(r.city, s["City/Town"])], ["state", r.st === s["State"]],
      ["phone", digits(r.phone) === digits(s["Telephone Number"])], ["ccn", r.ccn === r.external_id], ["category", r.cat === "hospice"], ["tag", r.tags?.includes("medicare_volunteer_program")]);
    const z = zips.get((s["ZIP Code"] ?? "").slice(0, 5));
    checks.push(["coords_near_zip", z ? haversineKm(r.lat, r.lon, z.lat, z.lng) < 3 : r.lat != null]);
  } else if (r.source === "hrsa_health_center") {
    const s = hrsa.get(r.external_id);
    if (!s) { problems.push(`${r.external_id}: not in HRSA file`); continue; }
    checks.push(["name_has_site", normName(r.name).includes(normName(s["Site Name"]).split(" ").slice(0, 3).join(" ")) || normName(s["Site Name"]).includes(normName(r.name))], ["address", eq(r.address, s["Site Address"])],
      ["city", eq(r.city, s["Site City"])], ["state", r.st === s["Site State Abbreviation"]], ["phone", digits(r.phone) === digits(s["Site Telephone Number"]) || (!r.phone && digits(s["Site Telephone Number"]).length !== 10)],
      ["website", r.website == null || (r.website != null && eq(r.website.replace(/^(https?:\/\/)?(www\.)?/i, ""), (s["Site Web Address"] ?? "").replace(/^(https?:\/\/)?(www\.)?/i, "")))],
      ["coords", Math.abs(r.lat - Number(s["Geocoding Artifact Address Primary Y Coordinate"])) < 0.001 && Math.abs(r.lon - Number(s["Geocoding Artifact Address Primary X Coordinate"])) < 0.001],
      ["permanent", s["Health Center Location Type Description"] === "Permanent"], ["not_school", !/school/i.test(s["Health Center Service Delivery Site Location Setting Description"])], ["hrsa_id", r.hrsa_site_id === r.external_id]);
  } else {
    const s = vha.get(r.external_id);
    if (!s) { problems.push(`${r.external_id}: not in VHA file`); continue; }
    checks.push(["name", eq(r.name, s.STA_NAME)], ["city", eq(r.city, s.S_CITY)], ["state", r.st === s.S_STATE], ["coords", Math.abs(r.lat - s.LAT) < 0.001 && Math.abs(r.lon - s.LON) < 0.001], ["tag_va", r.tags?.includes("va")]);
  }
  const bad = checks.filter(([, ok]) => !ok).map(([k]) => k);
  fieldsChecked += checks.length; fieldsOk += checks.length - bad.length;
  if (!bad.length) rowsOk++; else problems.push(`${r.source}/${r.external_id} ${r.name} | ${r.location} | failed: ${bad.join(",")}`);
}
out.sample = { size: rows.length, rows_all_fields_correct: rowsOk, row_accuracy_pct: +((100 * rowsOk) / rows.length).toFixed(1), fields_checked: fieldsChecked, field_accuracy_pct: +((100 * fieldsOk) / fieldsChecked).toFixed(2), problems };
out.sample_listing = rows.map((r) => `${r.source} ${r.external_id} | ${r.name} | ${r.location} | ${r.address ?? "-"} | ${r.phone ?? "-"} | ${r.website ?? "-"}`);
console.log(JSON.stringify(out, null, 2));
