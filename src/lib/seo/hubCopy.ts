/**
 * Copy for location hubs (titles, intros, FAQs). Shared by the React hub pages and the
 * prerender so crawlers and users read the same words. Only real counts are used.
 */
import { typeBreakdown, type StateDetail, type CityCount, type HubItem } from "./aggregate";
import { OPPORTUNITY_TYPE_PLURAL, type Faq } from "./jsonld";

const fmt = (n: number) => n.toLocaleString("en-US");

export function stateTitle(name: string, count?: number): string {
  return `Clinical Volunteering & Clinical Hours in ${name}${count ? ` (${fmt(count)} places)` : ""}`;
}

/** How many listings have a confirmed status, and how many of those accept applications now (accepting or rolling). */
export function statusTally(items: Array<Pick<HubItem, "status">>): { confirmed: number; open: number } {
  let confirmed = 0;
  let open = 0;
  for (const i of items) {
    if (!i.status) continue;
    confirmed++;
    if (i.status.status === "accepting" || i.status.status === "rolling") open++;
  }
  return { confirmed, open };
}

/** One honest sentence about how much of a place's data is confirmed. Counts only. */
export function statusCoverageSentence(items: Array<Pick<HubItem, "status">>): string {
  const { confirmed, open } = statusTally(items);
  if (!confirmed) return "ClinicalHours has not confirmed the application status of any of them yet, so check each site's own volunteer page.";
  return `Application status is confirmed for ${fmt(confirmed)} of them (${fmt(open)} accepting applications now or year-round); for the rest, check the site's own volunteer page.`;
}

export function stateDescription(d: Pick<StateDetail, "name" | "count" | "cities">, items: Array<Pick<HubItem, "status">> = []): string {
  const top = d.cities.slice(0, 3).map((c) => c.name);
  const cities = top.length ? ` including ${top.join(", ")}` : "";
  const { open } = statusTally(items);
  const openPart = open ? ` ${fmt(open)} with a confirmed open volunteer application.` : "";
  return `${fmt(d.count)} hospitals, clinics and programs in ${d.name}${cities} where pre-med, pre-PA and pre-nursing students can find clinical volunteering, shadowing and clinical hours.${openPart}`.slice(
    0,
    300,
  );
}

export function stateIntro(d: Pick<StateDetail, "name" | "count" | "byType" | "cities">, items: Array<Pick<HubItem, "status">> = []): string {
  const breakdown = typeBreakdown(d.byType, OPPORTUNITY_TYPE_PLURAL);
  const cityPart = d.cities.length
    ? ` The most listings are in ${d.cities
        .slice(0, 3)
        .map((c) => `${c.name} (${fmt(c.count)})`)
        .join(", ")}.`
    : "";
  return `ClinicalHours lists ${fmt(d.count)} places in ${d.name} where pre-med, pre-PA and pre-nursing students can look for clinical experience: ${breakdown}.${cityPart} ${statusCoverageSentence(items)}`;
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
      a: `Most hospitals take volunteer applications online through their volunteer services office. Many ask for an application, an interview or orientation, a background check, proof of vaccinations or a TB test, and a minimum time commitment, but each hospital sets its own rules. Apply early, since onboarding can take weeks.`,
    },
  ];
}

export function cityTitle(city: string, stateAbbr: string, count?: number): string {
  // "Hospital" because Search Console shows city pages ranking for "hospital volunteer (opportunities)".
  return `Hospital & Clinical Volunteering in ${city}, ${stateAbbr}${count ? `: ${fmt(count)} ${count === 1 ? "Place" : "Places"}` : ""}`;
}

export function cityDescription(city: string, stateName: string, count: number, items: HubItem[]): string {
  const names = items.slice(0, 2).map((i) => i.name);
  const { open } = statusTally(items);
  const openPart = open ? ` ${fmt(open)} with a confirmed open volunteer application.` : "";
  return `${fmt(count)} hospitals, clinics and programs in ${city}, ${stateName}${names.length ? ` such as ${names.join(" and ")}` : ""} where pre-meds can find hospital volunteer opportunities, clinical volunteering, shadowing and clinical hours.${openPart}`.slice(
    0,
    300,
  );
}

export function cityIntro(city: string, stateName: string, items: HubItem[]): string {
  const byType: Record<string, number> = {};
  for (const i of items) byType[i.type] = (byType[i.type] ?? 0) + 1;
  const withSite = items.filter((i) => i.hasWebsite).length;
  const sitePart = withSite ? ` ${fmt(withSite)} of them list a website.` : "";
  return `ClinicalHours lists ${fmt(items.length)} places in ${city}, ${stateName} where students can look for clinical experience: ${typeBreakdown(byType, OPPORTUNITY_TYPE_PLURAL)}.${sitePart} ${statusCoverageSentence(items)}`;
}

export function cityFaqs(city: string, stateName: string, items: HubItem[], nearby: CityCount[]): Faq[] {
  const hospitals = items.filter((i) => i.type === "hospital").slice(0, 3).map((i) => i.name);
  return [
    {
      q: `Which hospitals in ${city} accept pre-med volunteers?`,
      a: hospitals.length
        ? `Hospitals listed in ${city} include ${hospitals.join(", ")}. Many hospitals run a volunteer services program for students, and some have separate summer or teen programs, but age minimums differ by hospital. Confirm current openings and rules on each hospital's volunteer page.`
        : `ClinicalHours lists ${fmt(items.length)} clinical sites in ${city}. Check each listing for a link to its volunteer or careers page.`,
    },
    {
      q: `How many clinical opportunities are there in ${city}, ${stateName}?`,
      a: `ClinicalHours lists ${fmt(items.length)} hospitals, clinics and programs in ${city}.${nearby.length ? ` Nearby cities with listings include ${nearby.slice(0, 3).map((c) => c.name).join(", ")}.` : ""}`,
    },
    {
      q: `How long does it take to start volunteering at a hospital in ${city}?`,
      a: `It depends on the hospital. Many require an orientation, a background check and vaccination or TB records before a first shift, and those steps can take weeks. Applying to more than one program at once shortens the wait.`,
    },
  ];
}
