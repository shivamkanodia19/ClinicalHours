// Downloads the public federal source files into .data-src/ (gitignored, untrusted data).
// Polite: identifies as ClinicalHoursBot, 1 request/sec, skips files that already exist unless --force.
//   npx tsx scripts/directory/fetch-sources.ts [--force]
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { SRC } from "./lib.ts";

const UA = "ClinicalHoursBot/1.0 (+https://www.clinicalhours.org/bot)";
const force = process.argv.includes("--force");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string): Promise<Buffer> {
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(180_000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await sleep(1000);
  return buf;
}
function save(rel: string, data: Buffer | string) {
  const f = path.join(SRC, rel);
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, data);
  console.log("saved", rel);
}
const have = (rel: string) => !force && existsSync(path.join(SRC, rel));

async function cmsLatest(id: string): Promise<string> {
  const meta = JSON.parse(
    (await get(`https://data.cms.gov/provider-data/api/1/metastore/schemas/dataset/items/${id}`)).toString(),
  );
  return meta.distribution[0].downloadURL as string;
}

async function main() {
  // CMS Provider Data Catalog (public domain US government data)
  if (!have("cms/hospitals.csv")) save("cms/hospitals.csv", await get(await cmsLatest("xubh-q36u"))); // Hospital General Information
  if (!have("cms/hospice_general.csv")) save("cms/hospice_general.csv", await get(await cmsLatest("yc9t-dgbk"))); // Hospice - General Information
  // HRSA Data Warehouse: Health Center Service Delivery and Look-Alike Sites
  if (!have("hrsa/sites.csv"))
    save("hrsa/sites.csv", await get("https://data.hrsa.gov/DataDownload/DD_Files/Health_Center_Service_Delivery_and_LookAlike_Sites.csv"));
  // VA facilities: the VA Facilities API needs a key, so use the public HIFLD/VHA medical facilities layer
  // (VA station number, name, address, lat/lon; US government public-domain data, ArcGIS feature service mirror).
  if (!have("va/vha.json")) {
    const B = "https://services2.arcgis.com/VFLAJVozK0rtzQmT/arcgis/rest/services/Veterans_Health_Administration_Medical_Facilities/FeatureServer/0/query";
    const q = new URLSearchParams({
      where: "1=1", outFields: "STA_NO,PAR_STA_NO,S_ABBR,STA_NAME,S_ADD1,S_CITY,S_STATE,S_ZIP,LAT,LON",
      returnGeometry: "false", resultRecordCount: "2000", f: "json",
    });
    save("va/vha.json", await get(`${B}?${q}`));
  }
  // Census Gazetteer (ZCTA + place centroids) and TIGERweb state polygons (generalised), public domain
  if (!have("geo/gaz_zcta.zip")) save("geo/gaz_zcta.zip", await get("https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2023_Gazetteer/2023_Gaz_zcta_national.zip"));
  if (!have("geo/gaz_place.zip")) save("geo/gaz_place.zip", await get("https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2023_Gazetteer/2023_Gaz_place_national.zip"));
  for (const z of ["gaz_zcta", "gaz_place"]) {
    const dir = path.join(SRC, "geo");
    const txt = z === "gaz_zcta" ? "2023_Gaz_zcta_national.txt" : "2023_Gaz_place_national.txt";
    if (!existsSync(path.join(dir, txt))) execFileSync("unzip", ["-oq", path.join(dir, `${z}.zip`), "-d", dir]);
  }
  if (!have("geo/states.geojson")) {
    const q = new URLSearchParams({
      where: "1=1", outFields: "STUSAB,NAME", outSR: "4326", maxAllowableOffset: "0.002", f: "geojson",
    });
    save("geo/states.geojson", await get(`https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer/0/query?${q}`));
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
