/**
 * Copy for location hubs (titles, intros, FAQs). Shared by the React hub pages and the
 * prerender so crawlers and users read the same words. Only real counts are used.
 */
import { typeBreakdown, type StateDetail, type CityCount, type HubItem } from "./aggregate";
import { OPPORTUNITY_TYPE_PLURAL, type Faq } from "./jsonld";

const fmt = (n: number) => n.toLocaleString("en-US");

export function stateTitle(name: string): string {
  return `Clinical Volunteering & Clinical Hours in ${name}`;
}

export function stateDescription(d: Pick<StateDetail, "name" | "count" | "cities">): string {
  const top = d.cities.slice(0, 3).map((c) => c.name);
  const cities = top.length ? ` including ${top.join(", ")}` : "";
  return `${fmt(d.count)} hospitals, clinics and programs in ${d.name}${cities} where pre-med, pre-PA and pre-nursing students can find clinical volunteering, shadowing and clinical hours. Free.`.slice(
    0,
    300,
  );
}

export function stateIntro(d: Pick<StateDetail, "name" | "count" | "byType" | "cities">): string {
  const breakdown = typeBreakdown(d.byType, OPPORTUNITY_TYPE_PLURAL);
  const cityPart = d.cities.length
    ? ` The most listings are in ${d.cities
        .slice(0, 3)
        .map((c) => `${c.name} (${fmt(c.count)})`)
        .join(", ")}.`
    : "";
  return `ClinicalHours lists ${fmt(d.count)} places in ${d.name} where pre-med, pre-PA and pre-nursing students can look for clinical experience: ${breakdown}.${cityPart}`;
}

export function stateFaqs(d: Pick<StateDetail, "name" | "count" | "byType" | "cities">): Faq[] {
  const hospitals = d.byType.hospital ?? 0;
  const clinics = d.byType.clinic ?? 0;
  const topCity = d.cities[0];
  return [
    {
      q: `Where can pre-meds get clinical hours in ${d.name}?`,
      a: `ClinicalHours lists ${fmt(d.count)} sites in ${d.name}${hospitals ? `, including ${fmt(hospitals)} hospitals` : ""}${clinics ? ` and ${fmt(clinics)} clinics` : ""}. Hospital volunteer departments, free and community clinics, hospices and EMT courses are the most common starting points. Each listing links to the site's own volunteer or careers page.`,
    },
    {
      q: `Which city in ${d.name} has the most clinical opportunities?`,
      a: topCity
        ? `${topCity.name} has the most listings on ClinicalHours in ${d.name} (${fmt(topCity.count)}). Large metro areas usually have several hospital systems, so applying to more than one volunteer program shortens the wait.`
        : `Listings in ${d.name} are spread across many smaller towns. Search by distance from your address to see what is closest.`,
    },
    {
      q: `How do I apply to volunteer at a hospital in ${d.name}?`,
      a: `Most hospitals take volunteer applications online through their volunteer services office. Expect an application, an interview or orientation, a background check, a TB test and proof of vaccinations, and a minimum commitment (often about 3 to 4 hours a week for several months). Start 1 to 3 months before you want to begin.`,
    },
  ];
}

export function cityTitle(city: string, stateAbbr: string): string {
  return `Clinical Volunteering in ${city}, ${stateAbbr}`;
}

export function cityDescription(city: string, stateName: string, count: number, items: HubItem[]): string {
  const names = items.slice(0, 2).map((i) => i.name);
  return `${fmt(count)} hospitals, clinics and programs in ${city}, ${stateName}${names.length ? ` such as ${names.join(" and ")}` : ""} where pre-meds can find clinical volunteering, shadowing and clinical hours.`.slice(
    0,
    300,
  );
}

export function cityIntro(city: string, stateName: string, items: HubItem[]): string {
  const byType: Record<string, number> = {};
  for (const i of items) byType[i.type] = (byType[i.type] ?? 0) + 1;
  return `ClinicalHours lists ${fmt(items.length)} places in ${city}, ${stateName} where students can look for clinical experience: ${typeBreakdown(byType, OPPORTUNITY_TYPE_PLURAL)}. Compare them below, then check each site's volunteer page for current openings.`;
}

export function cityFaqs(city: string, stateName: string, items: HubItem[], nearby: CityCount[]): Faq[] {
  const hospitals = items.filter((i) => i.type === "hospital").slice(0, 3).map((i) => i.name);
  return [
    {
      q: `Which hospitals in ${city} accept pre-med volunteers?`,
      a: hospitals.length
        ? `Hospitals listed in ${city} include ${hospitals.join(", ")}. Most hospitals run a volunteer services program open to students 18 and older, and many accept high school students 16 and up in summer programs. Confirm current openings on each hospital's volunteer page.`
        : `ClinicalHours lists ${fmt(items.length)} clinical sites in ${city}. Check each listing for a link to its volunteer or careers page.`,
    },
    {
      q: `How many clinical opportunities are there in ${city}, ${stateName}?`,
      a: `ClinicalHours lists ${fmt(items.length)} hospitals, clinics and programs in ${city}.${nearby.length ? ` Nearby cities with listings include ${nearby.slice(0, 3).map((c) => c.name).join(", ")}.` : ""}`,
    },
    {
      q: `How long does it take to start volunteering at a hospital in ${city}?`,
      a: `Plan on 4 to 12 weeks from application to first shift. Hospitals usually require an orientation, a background check, a TB test and vaccination records. Applying to two or three programs at once is the fastest way to start.`,
    },
  ];
}
