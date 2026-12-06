/**
 * Copy for the national hub /clinical-volunteering, shared by the page (src/pages/StateHub.tsx, StatesIndex) and the
 * build-time prerender (scripts/prerender-seo.ts) so the two can't drift. This page owns the broad terms
 * "clinical volunteering", "clinical volunteering near me" and "hospital volunteer opportunities"
 * (docs/seo/keyword-map.md); city pages own the local versions.
 */
import { CITY_MIN_LISTINGS, type DatasetSummary } from "./aggregate";
import type { Faq } from "./jsonld";

const fmt = (n: number) => n.toLocaleString("en-US");

export const NATIONAL_PATH = "/clinical-volunteering";
export const NATIONAL_TITLE = "Hospital & Clinical Volunteering Opportunities by State";
export const NATIONAL_HEADING = "Clinical volunteering near you";

export function nationalDescription(s: Pick<DatasetSummary, "total"> | null): string {
  return s
    ? `${fmt(s.total)} hospitals, clinics, hospices and EMT programs across the US where pre-meds can find clinical volunteering. Pick your state or city. Free.`
    : "Hospitals, clinics, hospices and EMT programs in every US state where pre-meds can find clinical volunteering. Pick your state or city. Free.";
}

/** Answer-first definition, shown right under the heading. */
export const NATIONAL_INTRO =
  "Clinical volunteering is unpaid work where you interact with patients or directly support their care, for example in a hospital emergency department, a free clinic or a hospice. Pre-med, pre-PA and pre-nursing students do it to earn clinical hours for their applications. Pick your state or one of the largest cities below to see every place we list.";

export const NATIONAL_FAQS: Faq[] = [
  {
    q: "What is clinical volunteering?",
    a: "Unpaid work where you interact with patients or directly support their care, such as patient-facing hospital volunteering, free-clinic intake or hospice visits. It is how many pre-med, pre-PA and pre-nursing students earn their first clinical hours.",
  },
  {
    q: "How do I find clinical volunteering near me?",
    a: "Pick your state on this page, or search ClinicalHours by city or ZIP code. Each listing links to the site's own website, and listings marked accepting or opening soon have a volunteer application status we have checked.",
  },
  {
    q: "How old do you have to be to volunteer at a hospital?",
    a: "Each hospital sets its own minimum. UChicago Medicine lists 16 for its student pathway, and Houston Methodist runs a separate program for high school students aged 15 to 18. Check the hospital's volunteer page.",
  },
  {
    q: "Does clinical volunteering count as clinical hours?",
    a: "Yes, when you interact with patients. Patient-facing units such as the emergency department, oncology or pediatrics count; gift shop, front desk or filing roles usually do not.",
  },
];

/** Largest cities that have their own hub page, for internal links from the national page. */
export function topCities(s: Pick<DatasetSummary, "states">, n = 12): Array<{ name: string; abbr: string; path: string; count: number }> {
  return s.states
    .flatMap((st) =>
      st.cities
        .filter((c) => c.count >= CITY_MIN_LISTINGS)
        .map((c) => ({ name: c.name, abbr: st.abbr, path: `${NATIONAL_PATH}/${st.slug}/${c.slug}`, count: c.count })),
    )
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, n);
}
