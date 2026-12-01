import { SITE_URL } from "@/lib/site";
import { CITY_MIN_LISTINGS } from "@/lib/seo/aggregate";

/** Copy-paste snippet for /embed: the iframe plus a plain backlink (links inside an iframe don't count for the host page). */
export function widgetSnippet(o: { stateSlug: string; stateName: string; abbr: string; city?: { slug: string; name: string; count: number } }) {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const place = esc(o.city ? `${o.city.name}, ${o.abbr}` : o.stateName);
  const embed = `${SITE_URL}/embed?state=${o.stateSlug}${o.city ? `&city=${o.city.slug}` : ""}`;
  const hub = `${SITE_URL}/clinical-volunteering/${o.stateSlug}${o.city && o.city.count >= CITY_MIN_LISTINGS ? `/${o.city.slug}` : ""}`;
  // The plain link sits outside the iframe on purpose: links inside an iframe don't count for the host page.
  return `<iframe src="${embed}" title="Clinical volunteering in ${place}" width="100%" height="420" style="border:0;max-width:560px" loading="lazy"></iframe>
<p><a href="${hub}">Clinical volunteering in ${place}</a> from ClinicalHours</p>`;
}
