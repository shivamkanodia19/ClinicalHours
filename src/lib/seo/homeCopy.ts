/**
 * Home page copy, shared by the page (src/pages/Home.tsx) and the build-time prerender (scripts/prerender-seo.ts)
 * so the two can't drift. Most listings have no confirmed status: nothing here may suggest they all do.
 */
import type { Faq } from "./jsonld";

export const HOME_TITLE = "ClinicalHours: Find clinical volunteering and shadowing near you";
export const HOME_HEADING = "Find clinical volunteering near you. Track every hour.";

/** `total` is already formatted ("26,025"), or null while it isn't known. */
export const homeIntro = (total: string | null) =>
  `A directory of ${total ? `${total} ` : ""}hospitals, clinics, hospices and EMT programs, plus an hour tracker, for pre-med, pre-PA and pre-nursing students.`;

export const homeDescription = (total: string | null) =>
  `Search ${total ?? "thousands of"} hospitals, clinics, hospices and EMT programs for clinical volunteering, shadowing and clinical hours. Free for pre-med, pre-PA and pre-nursing students, with an hour tracker and AMCAS export.`;

export const OPEN_NOW_HEADING = "Open or opening soon";
/** The counts sentence, split so the year-round part can be a link. */
export const openNowLead = (accepting: string, soon: string) => `${accepting} places are accepting applications, ${soon} open soon and `;
export const openNowAllYear = (rolling: string) => `${rolling} take applications all year`;
export const OPEN_NOW_CAVEAT = "Most listings aren't confirmed yet. For those, check their website or call.";

export const HOME_STEPS: { title: string; body: string; link?: { to: string; label: string } }[] = [
  {
    title: "Find a place",
    body: "Search your city or ZIP. If we've checked a program's website, you'll see its status and the date.",
  },
  {
    title: "Apply",
    body: "Apply on the program's own site, or call. With an account you can save the place and set a follow-up date.",
    link: { to: "/guides/hospital-volunteer-requirements", label: "What hospitals ask before you start" },
  },
  {
    title: "Log your hours",
    body: "Add each shift with its date, hours and a note. Export a summary when you apply through AMCAS (for MD schools) or CASPA (for PA schools).",
    link: { to: "/clinical-hours-tracker", label: "See the hour tracker" },
  },
];

export const HOME_FAQS: Faq[] = [
  {
    q: "What is ClinicalHours?",
    a: "ClinicalHours is a website for pre-med, pre-PA and pre-nursing students. It lists hospitals, clinics, hospices and EMT programs across the United States where you can look for clinical experience, and it has a tracker for your hours and notes that you can export for AMCAS (the MD school application) or CASPA (the PA school application).",
  },
  {
    q: "What counts as clinical experience?",
    a: "Clinical experience, often counted as clinical hours, is time in a healthcare setting where you help patients or watch care up close. Common examples are hospital and hospice volunteering and working as a medical scribe, EMT, nursing assistant (CNA) or medical assistant. Physician shadowing is usually logged separately. Schools define this differently, so check the ones you're applying to.",
  },
  {
    q: "Does ClinicalHours show if a hospital is accepting volunteers?",
    a: "Only where we have found it. We read a program's own volunteer page and show accepting, opening soon, rolling (applications are taken all year) or closed, with the date we checked. Most listings have no confirmed status yet, so check their website or call. Programs change often, so confirm before you apply.",
  },
  {
    q: "Is ClinicalHours free, and do I need an account?",
    a: "Search, the map, hour logging and export cost nothing and work without an account. With a free account you can also save places, track applications and keep your hours on every device. AI writing tools are part of a separate paid plan, Premium.",
  },
];
