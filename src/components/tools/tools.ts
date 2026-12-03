import type { LucideIcon } from "lucide-react";
import { Calculator, Clock, FileText, Map, PenTool, Search, Target } from "lucide-react";

export type ToolTier = "free" | "premium" | "freemium";

export interface ToolDef {
  id: string;
  name: string;
  /** Verb-first task name for the Tools hub rows ("Log your clinical hours"). */
  task: string;
  /** One-line plain description for list rows. */
  tagline: string;
  /** Longer description for the hub and SEO. */
  description: string;
  href: string;
  icon: LucideIcon;
  tier: ToolTier;
  /** What is free vs. premium inside the tool (only for "freemium"). */
  tierNote?: string;
  /** Only useful for MD (AMCAS) applicants: shown last, labelled "For MD applicants", on other paths. */
  mdOnly?: boolean;
  /** Short right-aligned data label on the Tools hub ("Free", "700 chars"). Uppercased by DataLabel. */
  dataLabel: string;
}

/**
 * Every student-facing tool. Tiers mirror what the code actually gates:
 * - PremiumGate wraps /amcas, /competencies and /secondaries.
 * - /hours is free (logging, breakdown, heatmap, CSV + AMCAS export); structured reflections need Premium (HourTracker.tsx).
 * - /costs, /opportunities and /map are free.
 */
export const TOOLS: ToolDef[] = [
  {
    id: "hours",
    name: "Clinical Hours Tracker",
    task: "Log your clinical hours",
    tagline: "Add each shift the day you do it. Export a summary for AMCAS when you apply.",
    description:
      "Log each session with the organization, date, hours, supervisor and notes. Totals, a category breakdown and an activity heatmap update automatically, and you can export an AMCAS-ready summary or a CSV.",
    href: "/hours",
    icon: Clock,
    tier: "freemium",
    tierNote: "Logging, charts and export are free. Reflections on each session are Premium.",
    dataLabel: "Free",
  },
  {
    id: "opportunities",
    name: "Opportunity Search",
    task: "Find places that take volunteers",
    tagline: "Search hospitals, clinics, hospices and EMT programs near you, then save the ones you call.",
    description:
      "Search hospitals, clinics, hospices and EMT programs by name, type and distance, then save the ones you want to track.",
    href: "/opportunities",
    icon: Search,
    tier: "free",
    dataLabel: "Free",
  },
  {
    id: "map",
    name: "Opportunity Map",
    task: "See what's near you on a map",
    tagline: "Every listing on one map. Set a radius or show only the places you saved.",
    description: "Browse opportunities on an interactive map, filter by radius and switch to just your saved places.",
    href: "/map",
    icon: Map,
    tier: "free",
    dataLabel: "Free",
  },
  {
    id: "costs",
    name: "Application Cost Calculator",
    task: "Estimate what applying will cost",
    tagline: "Primaries, secondaries, the MCAT and interview travel, with or without Fee Assistance.",
    description:
      "Enter how many MD, DO and Texas schools you plan to apply to and get an itemized estimate of primary, secondary, testing and interview costs, with or without AAMC Fee Assistance.",
    href: "/costs",
    icon: Calculator,
    tier: "free",
    dataLabel: "Free",
  },
  {
    id: "amcas",
    name: "AMCAS Activity Writer",
    task: "Draft your AMCAS activity descriptions",
    tagline: "Turn a few notes into a 700-character first draft you then rewrite in your own words.",
    description:
      "Add an activity, jot a few notes and generate a first draft of your 700-character description, plus 1,325-character Most Meaningful essays. Edit, copy and save drafts.",
    href: "/amcas",
    icon: FileText,
    tier: "premium",
    mdOnly: true,
    dataLabel: "700 chars",
  },
  {
    id: "competencies",
    name: "AAMC Competency Tracker",
    task: "Check which competencies your reflections cover",
    tagline: "Matches your reflections to the 17 AAMC competencies and shows the ones you haven't written about.",
    description:
      "Maps the reflections you write in the hours tracker onto the 17 AAMC premed competencies and highlights the gaps.",
    href: "/competencies",
    icon: Target,
    tier: "premium",
    mdOnly: true,
    dataLabel: "17 competencies",
  },
  {
    id: "secondaries",
    name: "Secondary Essay Coach",
    task: "Plan secondary essays from your own stories",
    tagline: "Paste a prompt to see what it's really asking and which of your reflections fit it.",
    description:
      "Paste a secondary prompt to see which common archetype it fits, pull matching moments from your own reflections and get a suggested outline.",
    href: "/secondaries",
    icon: PenTool,
    tier: "premium",
    dataLabel: "12 prompt types",
  },
];

export const getTool = (id: string): ToolDef | undefined => TOOLS.find((t) => t.id === id);

/**
 * The tools as one path should read them: AMCAS and MD-fee wording swapped for the student's own application
 * service, and MD-only tools marked "For MD applicants" and moved after the general ones.
 */
export function toolsForPath(tools: ToolDef[], appName: string, md: boolean): ToolDef[] {
  if (md) return tools;
  const adapted = tools.map((t): ToolDef => {
    if (t.id === "hours") {
      return { ...t, tagline: `Add each shift as you go. Export a summary for ${appName} when you apply.` };
    }
    if (t.id === "costs") {
      return { ...t, tagline: "Application fees, tests and interview travel, with or without a fee waiver." };
    }
    if (t.mdOnly) return { ...t, tierNote: "For MD applicants" };
    return t;
  });
  return [...adapted.filter((t) => !t.mdOnly), ...adapted.filter((t) => t.mdOnly)];
}
