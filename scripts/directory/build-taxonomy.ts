// Derives category/tags/state/city/system_key for every opportunities row and the candidate
// new facilities. Pure and deterministic: same inputs -> byte-identical output.
//   npx tsx scripts/directory/build-taxonomy.ts [--refresh]     (--refresh re-exports rows from the DB)
// Output: .data-src/out/{derived.json,candidates.json,summary.json}
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import {
  SRC, STATE_SET, haversineKm, nameTokens, distinctive, normCity, nameScore, normalizeHost, systemKey,
  parseLocation, parseZip, readCsv, sql, title,
} from "./lib.ts";
import { TAXONOMY_VERSION, classifyCategory, classifyTags, type Signals } from "./classify.ts";

interface Opp { id: string; name: string; type: string; location: string | null; lat: number | null; lon: number | null; website: string | null }
const OUT = path.join(SRC, "out");
mkdirSync(OUT, { recursive: true });

// ------------------------------------------------------------------------------------ load
const oppsFile = path.join(SRC, "db/opps.json");
if (process.argv.includes("--refresh") || !existsSync(oppsFile)) {
  mkdirSync(path.dirname(oppsFile), { recursive: true });
  const rows = sql(
    "select id,name,type::text as type,location,latitude::float8 as lat,longitude::float8 as lon,website from public.opportunities order by id",
  );
  writeFileSync(oppsFile, JSON.stringify(rows));
}
const opps: Opp[] = (JSON.parse(readFileSync(oppsFile, "utf8")) as Opp[]).sort((a, b) => (a.id < b.id ? -1 : 1));

// ZCTA + place centroids (Census gazetteer)
function readTsv(file: string): Record<string, string>[] {
  const [h, ...lines] = readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean);
  const cols = h.split("\t").map((c) => c.trim());
  return lines.map((l) => Object.fromEntries(l.split("\t").map((v, i) => [cols[i], v.trim()])));
}
const zcta = new Map<string, [number, number]>();
for (const r of readTsv(path.join(SRC, "geo/2023_Gaz_zcta_national.txt"))) zcta.set(r.GEOID, [Number(r.INTPTLAT), Number(r.INTPTLONG)]);
interface Place { name: string; state: string; lat: number; lon: number }
const places: Place[] = readTsv(path.join(SRC, "geo/2023_Gaz_place_national.txt")).map((r) => ({
  name: r.NAME.replace(new RegExp(`\\s+${r.LSAD === "25" ? "city" : r.LSAD === "43" ? "town" : r.LSAD === "47" ? "village" : r.LSAD === "57" ? "CDP" : r.LSAD === "21" ? "borough" : "zzzz"}$`, "i"), "")
    .replace(/\s+(city|town|village|CDP|borough|municipality|comunidad|zona urbana|urbanizacion)$/i, ""),
  state: r.USPS, lat: Number(r.INTPTLAT), lon: Number(r.INTPTLONG),
}));
const placesByState = new Map<string, Place[]>();
for (const p of places) (placesByState.get(p.state) ?? placesByState.set(p.state, []).get(p.state)!).push(p);

// state polygons
interface Poly { code: string; geom: any; bbox: [number, number, number, number] }
const polys: Poly[] = (JSON.parse(readFileSync(path.join(SRC, "geo/states.geojson"), "utf8")).features as any[])
  .filter((f) => STATE_SET.has(f.properties.STUSAB))
  .map((f) => {
    let minx = 180, miny = 90, maxx = -180, maxy = -90;
    const walk = (c: any): void => { if (typeof c[0] === "number") { minx = Math.min(minx, c[0]); maxx = Math.max(maxx, c[0]); miny = Math.min(miny, c[1]); maxy = Math.max(maxy, c[1]); } else c.forEach(walk); };
    walk(f.geometry.coordinates);
    return { code: f.properties.STUSAB as string, geom: f, bbox: [minx, miny, maxx, maxy] as [number, number, number, number] };
  });
function pip(lat: number, lon: number): string | null {
  for (const p of polys) {
    const [a, b, c, d] = p.bbox;
    if (lon < a || lon > c || lat < b || lat > d) continue;
    if (booleanPointInPolygon([lon, lat], p.geom)) return p.code;
  }
  return null;
}
function nearestPlace(lat: number, lon: number, state: string | null): { place: Place; km: number } | null {
  let best: { place: Place; km: number } | null = null;
  const pool = state ? placesByState.get(state) ?? places : places;
  for (const p of pool) {
    if (Math.abs(p.lat - lat) > 0.6 || Math.abs(p.lon - lon) > 0.8) continue;
    const km = haversineKm(lat, lon, p.lat, p.lon);
    if (!best || km < best.km) best = { place: p, km };
  }
  return best;
}

// ------------------------------------------------------------------------------------ candidates sources
interface Cand {
  id: string; name: string; tokens: string[]; dist: Set<string>; full: string;
  city: string; cityNorm: string; state: string; lat: number | null; lon: number | null; host: string | null;
  zip: string | null; raw: Record<string, unknown>;
}
function mkCand(id: string, name: string, city: string, state: string, lat: number | null, lon: number | null, website: string | null, zip: string | null, raw: Record<string, unknown>): Cand {
  const tokens = nameTokens(name);
  return { id, name, tokens, dist: distinctive(tokens), full: tokens.join(" "), city, cityNorm: normCity(city), state, lat, lon, host: normalizeHost(website), zip, raw };
}
function zipCoord(z: string | null): [number, number] | null { return z && zcta.has(z) ? zcta.get(z)! : null; }

const cmsHospitals = readCsv(path.join(SRC, "cms/hospitals.csv")).map((r) => {
  const zip = parseZip(r["ZIP Code"]); const c = zipCoord(zip);
  return mkCand(r["Facility ID"], r["Facility Name"], r["City/Town"], r["State"], c?.[0] ?? null, c?.[1] ?? null, null, zip, { type: r["Hospital Type"], ownership: r["Hospital Ownership"], address: r["Address"], phone: r["Telephone Number"] });
}).filter((c) => STATE_SET.has(c.state));
const cmsHospices = readCsv(path.join(SRC, "cms/hospice_general.csv")).map((r) => {
  const zip = parseZip(r["ZIP Code"]); const c = zipCoord(zip);
  return mkCand(r["CMS Certification Number (CCN)"], r["Facility Name"], r["City/Town"], r["State"], c?.[0] ?? null, c?.[1] ?? null, null, zip, { ownership: r["Ownership Type"], address: r["Address Line 1"], phone: r["Telephone Number"] });
}).filter((c) => STATE_SET.has(c.state));
const hrsaAll = readCsv(path.join(SRC, "hrsa/sites.csv"));
const hrsa = hrsaAll.map((r) => {
  const lat = Number(r["Geocoding Artifact Address Primary Y Coordinate"]), lon = Number(r["Geocoding Artifact Address Primary X Coordinate"]);
  return mkCand(r["BPHC Assigned Number"], r["Site Name"], r["Site City"], r["Site State Abbreviation"], Number.isFinite(lat) && lat ? lat : null, Number.isFinite(lon) && lon ? lon : null, r["Site Web Address"], parseZip(r["Site Postal Code"]), {
    org: r["Health Center Name"], hcNumber: r["Health Center Number"], address: r["Site Address"], phone: r["Site Telephone Number"],
    setting: r["Health Center Service Delivery Site Location Setting Description"], locType: r["Health Center Location Type Description"], calendar: r["Health Center Operating Calendar"], type: r["Health Center Type"],
  });
}).filter((c) => STATE_SET.has(c.state));
const vhaRaw = (JSON.parse(readFileSync(path.join(SRC, "va/vha.json"), "utf8")).features as any[]).map((f) => f.attributes);
const vaAll = vhaRaw.filter((a) => ["VAMC", "HCC", "CLC"].includes(a.S_ABBR) && STATE_SET.has(a.S_STATE)).map((a) =>
  mkCand(String(a.STA_NO), a.STA_NAME, a.S_CITY, a.S_STATE, a.LAT, a.LON, null, parseZip(a.S_ZIP), { kind: a.S_ABBR, address: a.S_ADD1 }));

// ------------------------------------------------------------------------------------ step A: state + city
interface Derived {
  id: string; state_code: string | null; city: string | null; state_source: string; city_source: string;
  junk_location: boolean; state_conflict: boolean;
}
const derived = new Map<string, Derived>();
for (const o of opps) {
  const loc = parseLocation(o.location);
  const hasCoord = o.lat != null && o.lon != null && Math.abs(o.lat) > 0.01;
  const pipState = hasCoord ? pip(o.lat!, o.lon!) : null;
  let state: string | null = null, ss = "none";
  let city = loc.city;
  if (loc.ambiguousState) {
    // "Washington" / "Nevada" / "Indiana": coordinates decide whether it is a state name or a city name
    if (pipState) { state = pipState; ss = "polygon"; if (pipState === loc.ambiguousState) city = null; }
    else { state = loc.ambiguousState; ss = "location_state_name"; city = null; }
  } else if (loc.state) { state = loc.state; ss = "location"; }
  if (!state && pipState) { state = pipState; ss = "polygon"; }
  else if (!state && hasCoord) {
    const np = nearestPlace(o.lat!, o.lon!, null);
    if (np && np.km <= 40) { state = np.place.state; ss = "nearest_place"; }
  }
  const conflict = !!(loc.state && pipState && loc.state !== pipState);
  derived.set(o.id, { id: o.id, state_code: state, city, state_source: ss, city_source: city ? "location" : "none", junk_location: loc.junk, state_conflict: conflict });
}

// ------------------------------------------------------------------------------------ step B: matching
interface Match { cand: Cand; score: number; km: number | null; how: string }
function buildIndex(cands: Cand[]) {
  const byState = new Map<string, Cand[]>(), inv = new Map<string, Cand[]>(), exact = new Map<string, number>();
  for (const c of cands) {
    (byState.get(c.state) ?? byState.set(c.state, []).get(c.state)!).push(c);
    for (const t of c.dist) { const k = c.state + "|" + t; (inv.get(k) ?? inv.set(k, []).get(k)!).push(c); }
    const ek = c.state + "|" + c.full; exact.set(ek, (exact.get(ek) ?? 0) + 1);
  }
  return { byState, inv, exact };
}
const cityToks = (a: string, b: string) => new Set([...a.split(" "), ...b.split(" ")].filter(Boolean));
function matchSet(cands: Cand[], maxKm: number, minScore: number): Map<string, Match> {
  const idx = buildIndex(cands);
  const out = new Map<string, Match>();
  for (const o of opps) {
    const d = derived.get(o.id)!;
    if (!d.state_code) continue;
    const toks = nameTokens(o.name), dist = distinctive(toks), full = toks.join(" ");
    const pool = new Set<Cand>();
    for (const t of dist) for (const c of idx.inv.get(d.state_code + "|" + t) ?? []) pool.add(c);
    if (!dist.size) for (const c of idx.byState.get(d.state_code) ?? []) pool.add(c);
    const ocity = normCity(d.city), host = normalizeHost(o.website);
    let best: Match | null = null;
    for (const c of pool) {
      const s = nameScore(toks, c.tokens, cityToks(ocity, c.cityNorm));
      if (s < 0.5) continue;
      const km = o.lat != null && c.lat != null ? haversineKm(o.lat, o.lon!, c.lat, c.lon!) : null;
      const cityEq = ocity !== "" && ocity === c.cityNorm;
      const locOK = cityEq || (km != null && km <= maxKm);
      let how = "";
      if (s >= 0.999 && locOK) how = "exact+loc";
      else if (s >= 0.999 && idx.exact.get(d.state_code + "|" + full) === 1 && ocity === "") how = "exact+unique_state";
      else if (s >= minScore && locOK) how = "fuzzy+loc";
      else if (host && c.host && host === c.host && cityEq && s >= 0.5) how = "host+city";
      if (!how) continue;
      if (!best || s > best.score || (s === best.score && (km ?? 1e9) < (best.km ?? 1e9))) best = { cand: c, score: s, km, how };
    }
    if (best) out.set(o.id, best);
  }
  return out;
}
const mHospital = matchSet(cmsHospitals, 25, 0.8);
const mHospice = matchSet(cmsHospices, 25, 0.85);
const mHrsa = matchSet(hrsa, 15, 0.8);
const mVa = matchSet(vaAll, 15, 0.8);

// ------------------------------------------------------------------------------------ step C: classify
const rows: any[] = [];
let tagCounts: Record<string, number> = {};
for (const o of opps) {
  const d = derived.get(o.id)!;
  const hosp = mHospital.get(o.id), hsp = mHospice.get(o.id), hr = mHrsa.get(o.id), va = mVa.get(o.id);
  const sig: Signals = {
    name: o.name, legacyType: o.type,
    cmsHospital: hosp ? { ccn: hosp.cand.id, type: String(hosp.cand.raw.type) } : null,
    hrsaSite: hr ? { id: hr.cand.id, hospitalColocated: /Hospital/i.test(String(hr.cand.raw.setting)) } : null,
    cmsHospice: hsp ? { ccn: hsp.cand.id } : null,
    vaFacility: !!va,
  };
  const { category, source } = classifyCategory(sig);
  const tags = classifyTags(sig, category);
  for (const t of tags) tagCounts[t] = (tagCounts[t] ?? 0) + 1;
  // city fallback: federal postal city, else nearest census place within 10 km
  let city = d.city, cs = d.city_source;
  if (!city) {
    const fed = hosp ?? hr ?? va ?? hsp;
    if (fed && fed.cand.city) { city = title(fed.cand.city); cs = "federal_match"; }
    else if (o.lat != null && Math.abs(o.lat) > 0.01) {
      const np = nearestPlace(o.lat, o.lon!, d.state_code);
      if (np && np.km <= 10) { city = np.place.name; cs = "nearest_place"; }
    }
  }
  if (city && /^washington,?\s+d\.?c\.?$/i.test(city)) city = "Washington";
  const host = normalizeHost(o.website);
  rows.push({
    id: o.id, category, category_source: source, tags, state_code: d.state_code, city, system_key: systemKey(host),
    ccn: hosp?.cand.id ?? (source === "cms_hospice" ? hsp?.cand.id : null) ?? null, hrsa_site_id: hr?.cand.id ?? null,
    _state_source: d.state_source, _city_source: cs, _junk: d.junk_location, _conflict: d.state_conflict,
    _match: { hospital: hosp ? [hosp.cand.id, hosp.how, +hosp.score.toFixed(2)] : null, hospice: hsp ? [hsp.cand.id, hsp.how] : null, hrsa: hr ? [hr.cand.id, hr.how] : null, va: va ? [va.cand.id, va.how] : null },
  });
}

// ------------------------------------------------------------------------------------ step D: candidates (new facilities for review)
function nearestOpp(c: Cand): { id: string; km: number } | null {
  if (c.lat == null) return null;
  let best: { id: string; km: number } | null = null;
  for (const o of opps) {
    if (o.lat == null || Math.abs(o.lat - c.lat) > 1 || Math.abs(o.lon! - c.lon!) > 1.3) continue;
    const km = haversineKm(c.lat, c.lon!, o.lat, o.lon!);
    if (!best || km < best.km) best = { id: o.id, km };
  }
  return best;
}
const matchedIds = (m: Map<string, Match>) => new Set([...m.values()].map((x) => x.cand.id));
const candidates: any[] = [];
const push = (source: string, c: Cand, category: string, tags: string[], coordBasis: string | null, extra: Record<string, unknown>) => {
  const n = nearestOpp(c);
  candidates.push({
    source, source_id: c.id, name: title(c.name), address: c.raw.address ? title(String(c.raw.address)) : null,
    city: title(c.city), state_code: c.state, zip: c.zip, latitude: c.lat, longitude: c.lon, coord_basis: coordBasis,
    phone: (c.raw.phone as string) || null, website: null, category, tags, extra,
    nearest_opportunity_id: n?.id ?? null, nearest_distance_km: n ? +n.km.toFixed(2) : null,
  });
};
const hospiceUsed = new Set(rows.filter((r) => r.category_source === "cms_hospice").map((r) => String(r._match.hospice[0])));
const hospiceMatched = hospiceUsed;
for (const c of cmsHospices) if (!hospiceMatched.has(c.id)) push("cms_hospice", c, "hospice", [], c.lat != null ? "zcta_centroid" : null, { ownership: c.raw.ownership });
const hrsaMatched = matchedIds(mHrsa);
let hrsaSkipped = 0;
for (const c of hrsa) {
  if (hrsaMatched.has(c.id)) continue;
  const r = c.raw as Record<string, string>;
  if (r.locType !== "Permanent" || /School/i.test(r.setting) ) { hrsaSkipped++; continue; }
  push("hrsa_health_center", c, "community_health_center", [], c.lat != null ? "source" : null, { org: r.org, health_center_number: r.hcNumber, setting: r.setting, calendar: r.calendar, type: r.type, host: c.host });
}
const vaMatched = matchedIds(mVa);
for (const c of vaAll) if (!vaMatched.has(c.id)) push("va_facility", c, "hospital", ["va"], "source", { kind: c.raw.kind });
candidates.sort((a, b) => (a.source + a.source_id < b.source + b.source_id ? -1 : 1));

// ------------------------------------------------------------------------------------ write + summary
const count = <T,>(xs: T[], f: (x: T) => string) => xs.reduce<Record<string, number>>((m, x) => { const k = f(x); m[k] = (m[k] ?? 0) + 1; return m; }, {});
const legacyById = new Map(opps.map((o) => [o.id, o.type]));
const hosts = new Set(rows.map((r) => r.system_key).filter(Boolean));
const summary = {
  taxonomy_version: TAXONOMY_VERSION,
  rows: rows.length,
  category_before_legacy_type: count(opps, (o) => o.type),
  category_after: count(rows, (r) => r.category),
  category_by_source: count(rows, (r) => r.category_source),
  legacy_to_category: count(rows, (r) => `${legacyById.get(r.id)} -> ${r.category}`),
  tags: tagCounts,
  state_code_non_null: rows.filter((r) => r.state_code).length,
  state_code_null: rows.filter((r) => !r.state_code).length,
  state_source: count(rows, (r) => r._state_source),
  state_conflicts_location_vs_polygon: rows.filter((r) => r._conflict).length,
  junk_locations: rows.filter((r) => r._junk).length,
  city_non_null: rows.filter((r) => r.city).length,
  city_source: count(rows, (r) => r._city_source),
  matched: { cms_hospital: mHospital.size, cms_hospice: mHospice.size, hrsa: mHrsa.size, va: mVa.size },
  distinct_system_keys: hosts.size,
  rows_with_website_host: opps.filter((o) => normalizeHost(o.website)).length,
  candidates: count(candidates, (c) => c.source),
  candidates_with_nearby_existing_under_0_3km: candidates.filter((c) => c.nearest_distance_km != null && c.nearest_distance_km < 0.3).length,
  hrsa_sites_skipped_school_mobile_seasonal: hrsaSkipped,
  source_counts: { cms_hospitals: cmsHospitals.length, cms_hospices: cmsHospices.length, hrsa_sites: hrsa.length, va_facilities_vamc_hcc_clc: vaAll.length },
};
const derivedJson = JSON.stringify(rows);
writeFileSync(path.join(OUT, "derived.json"), derivedJson);
writeFileSync(path.join(OUT, "candidates.json"), JSON.stringify(candidates));
writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
console.log("derived sha256", createHash("sha256").update(derivedJson).digest("hex"));
