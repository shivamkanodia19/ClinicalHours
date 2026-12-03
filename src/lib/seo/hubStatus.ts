/**
 * Confirmed application status, in words. Shared by the React hubs and listing pages and by the prerender, so users and
 * crawlers read the same sentences. Only listings with a confirmed status carry one; everything else stays "not confirmed".
 */
import type { HubItem } from "./aggregate";
import type { Faq } from "./jsonld";

export type StatusKind = "accepting" | "rolling" | "opening_soon" | "closed";

/** The status fields a page may show. Dates are YYYY-MM-DD. */
export interface ItemStatus {
  status: StatusKind;
  program: string;
  opens_on?: string;
  closes_on?: string;
  checked_on?: string;
}

export const STATUS_LABEL: Record<string, string> = {
  accepting: "Accepting applications",
  rolling: "Rolling applications (accepted year-round)",
  opening_soon: "Opening soon",
  closed: "Closed for now",
};

export const PROGRAM_LABEL: Record<string, string> = {
  general_volunteer: "Volunteer program",
  student_volunteer: "Student volunteer program",
  teen_volunteer: "Teen (high school) volunteer program",
  shadowing: "Physician shadowing",
};
export const programLabel = (p: string) => PROGRAM_LABEL[p] ?? "Volunteer program";

const fmt = (n: number) => n.toLocaleString("en-US");

export function longDate(d: string): string {
  const t = new Date(`${d.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(t.getTime())
    ? d
    : t.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** One plain sentence about the status, used in the intro, the FAQ and llms-full. */
export function statusSentence(name: string, s: ItemStatus): string {
  const prog = programLabel(s.program).toLowerCase();
  const when = s.checked_on ? ` as of ${longDate(s.checked_on)}` : "";
  switch (s.status) {
    case "accepting":
      return `${name}'s ${prog} was accepting applications${when}${s.closes_on ? `, with a deadline of ${longDate(s.closes_on)}` : ""}.`;
    case "rolling":
      return `${name}'s ${prog} accepts applications on a rolling basis${when}.`;
    case "opening_soon":
      return `${name}'s ${prog} was not yet open${when}${s.opens_on ? ` and is expected to open on ${longDate(s.opens_on)}` : " but is expected to open soon"}.`;
    case "closed":
      return `${name}'s ${prog} was closed to new applications${when}${s.opens_on ? `; it is expected to reopen on ${longDate(s.opens_on)}` : ""}.`;
  }
}

export const STATUS_ORDER: StatusKind[] = ["accepting", "opening_soon", "rolling", "closed"];
export const STATUS_ANSWER_LIST_CAP = 25;

export interface StatusRowView {
  slug: string;
  name: string;
  program: string;
  status: StatusKind;
  statusLabel: string;
  when: string;
  checked: string;
}

export interface HubStatusSummary {
  answer: string;
  rows: StatusRowView[];
  /** Rows beyond the cap, linked to the openings page. */
  hiddenRows: number;
  faqs: Faq[];
  counts: Record<StatusKind, number>;
  asOf: string;
}

const whenText = (st: ItemStatus): string =>
  st.status === "accepting"
    ? st.closes_on
      ? `Deadline ${longDate(st.closes_on)}`
      : "Open now"
    : st.opens_on
      ? `Opens ${longDate(st.opens_on)}`
      : "";

/**
 * Answer-first block for a state or city hub, built from the confirmed statuses of its listings.
 * Null when none are confirmed. `fallbackDate` (ISO) is only used if no row carries a check date.
 */
export function hubStatusSummary(
  place: string,
  items: Array<Pick<HubItem, "slug" | "name" | "status">>,
  fallbackDate: string,
): HubStatusSummary | null {
  const rows = items
    .filter((i): i is typeof i & { status: ItemStatus } => Boolean(i.status))
    .sort((x, y) => STATUS_ORDER.indexOf(x.status.status) - STATUS_ORDER.indexOf(y.status.status) || x.name.localeCompare(y.name));
  if (!rows.length) return null;
  const of = (s: StatusKind) => rows.filter((r) => r.status.status === s);
  const accepting = of("accepting");
  const soon = of("opening_soon");
  const rolling = of("rolling");
  const asOf = longDate(rows.map((r) => r.status.checked_on ?? "").sort().pop() || fallbackDate);
  const names = accepting.slice(0, 5).map((r) => r.name);
  const more = accepting.length - names.length;
  const nameList = names.join(", ") + (more > 0 ? `, and ${fmt(more)} more` : "");
  const lead = accepting.length
    ? `As of ${asOf}, ${fmt(accepting.length)} ${accepting.length === 1 ? "hospital or clinic" : "hospitals and clinics"} in ${place} ${accepting.length === 1 ? "was" : "were"} accepting volunteer applications: ${nameList}.`
    : `As of ${asOf}, ClinicalHours found no hospitals or clinics in ${place} accepting volunteer applications right now.`;
  const tail = [
    rolling.length ? `${fmt(rolling.length)} more accept applications year-round.` : "",
    soon.length ? `${fmt(soon.length)} ${soon.length === 1 ? "is" : "are"} expected to open soon.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const answer = `${lead}${tail ? ` ${tail}` : ""}`;
  const shown = rows.slice(0, STATUS_ANSWER_LIST_CAP);
  const faqs: Faq[] = [
    { q: `Which hospitals in ${place} are accepting volunteer applications?`, a: answer },
    {
      q: `Can I volunteer at a hospital in ${place} at any time of year?`,
      a: rolling.length
        ? `Some can. As of ${asOf}, ${fmt(rolling.length)} listings in ${place} accept applications on a rolling basis, including ${rolling
            .slice(0, 3)
            .map((r) => r.name)
            .join(", ")}. Other programs open applications only in set windows.`
        : `Most programs open applications in set windows. Check each listing's status and date, then confirm on the hospital's own volunteer page.`,
    },
    {
      q: "How current is this information?",
      a: `ClinicalHours reads each hospital's own volunteer page automatically and shows the date it was checked. The newest check on this page is ${asOf}. Confirm on the hospital's page before you apply.`,
    },
  ];
  return {
    answer,
    rows: shown.map((r) => ({
      slug: r.slug,
      name: r.name,
      program: r.status.program,
      status: r.status.status,
      statusLabel: STATUS_LABEL[r.status.status],
      when: whenText(r.status),
      checked: r.status.checked_on ? longDate(r.status.checked_on) : "",
    })),
    hiddenRows: rows.length - shown.length,
    faqs,
    counts: { accepting: accepting.length, opening_soon: soon.length, rolling: rolling.length, closed: of("closed").length },
    asOf,
  };
}
