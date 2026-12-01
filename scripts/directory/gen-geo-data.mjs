// Emits the two CSV-ish data blocks embedded in supabase/migrations/20261202000020_directory_read_api.sql.
// Source: US Census Bureau 2023 Gazetteer (ZCTA + Places) and TIGERweb state polygons, all public domain.
// Inputs live in .data-src/geo (gitignored; fetched by scripts/directory/fetch-sources.ts).
// Usage: node scripts/directory/gen-geo-data.mjs <outdir>   -> writes zip.txt and place.txt
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const pip = require("@turf/boolean-point-in-polygon").default ?? require("@turf/boolean-point-in-polygon");

const SRC = path.resolve(".data-src/geo");
const out = process.argv[2];
if (!out) throw new Error("outdir required");
const STATES = new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR GU VI".split(" "));
const tsv = (f) => {
  const [h, ...rows] = readFileSync(path.join(SRC, f), "utf8").split(/\r?\n/).filter(Boolean);
  const cols = h.split("\t").map((c) => c.trim());
  return rows.map((r) => Object.fromEntries(r.split("\t").map((v, i) => [cols[i], v.trim()])));
};

const polys = JSON.parse(readFileSync(path.join(SRC, "states.geojson"), "utf8")).features
  .filter((f) => STATES.has(f.properties.STUSAB))
  .map((f) => {
    let a = 180, b = 90, c = -180, d = -90;
    const walk = (x) => { if (typeof x[0] === "number") { a = Math.min(a, x[0]); c = Math.max(c, x[0]); b = Math.min(b, x[1]); d = Math.max(d, x[1]); } else x.forEach(walk); };
    walk(f.geometry.coordinates);
    return { code: f.properties.STUSAB, f, bb: [a, b, c, d] };
  });
const stateOf = (lat, lng) => {
  for (const p of polys) if (lng >= p.bb[0] && lng <= p.bb[2] && lat >= p.bb[1] && lat <= p.bb[3] && pip([lng, lat], p.f)) return p.code;
  return "";
};

const zips = [];
let zNoState = 0;
for (const r of tsv("2023_Gaz_zcta_national.txt")) {
  const lat = Number(r.INTPTLAT), lng = Number(r.INTPTLONG);
  if (!/^\d{5}$/.test(r.GEOID) || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
  const st = stateOf(lat, lng);
  if (!st) zNoState++;
  zips.push(`${r.GEOID},${lat.toFixed(5)},${lng.toFixed(5)},${st}`);
}
writeFileSync(path.join(out, "zip.txt"), zips.join("\n") + "\n");

const SUFFIX = /\s+(city and borough|consolidated government|metropolitan government|unified government|urban county|city|town|village|borough|CDP|municipality|municipio|comunidad|zona urbana|plantation|township)(\s*\(balance\))?$/i;
const best = new Map();
for (const r of tsv("2023_Gaz_place_national.txt")) {
  if (!STATES.has(r.USPS)) continue;
  let n = r.NAME;
  for (let i = 0; i < 2; i++) n = n.replace(SUFFIX, "");
  n = n.replace(/\|/g, " ").trim();
  const lat = Number(r.INTPTLAT), lng = Number(r.INTPTLONG);
  if (!n || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
  const incorporated = r.LSAD !== "57" && r.LSAD !== "62" ? 1 : 0;
  const key = `${n.toLowerCase()}|${r.USPS}`;
  const cand = { n, st: r.USPS, lat, lng, inc: incorporated, area: Number(r.ALAND_SQMI) || 0 };
  const cur = best.get(key);
  if (!cur || cand.inc > cur.inc || (cand.inc === cur.inc && cand.area > cur.area)) best.set(key, cand);
}
const places = [...best.values()].sort((a, b) => b.inc - a.inc || b.area - a.area)
  .map((p) => `${p.n}|${p.st}|${p.lat.toFixed(5)}|${p.lng.toFixed(5)}`);
writeFileSync(path.join(out, "place.txt"), places.join("\n") + "\n");
console.log(JSON.stringify({ zips: zips.length, zipsWithoutState: zNoState, places: places.length }));
