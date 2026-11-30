import type { LucideIcon } from "lucide-react";
import { Calculator, Clock, FileText, Map, PenTool, Search, Target } from "lucide-react";

export type ToolTier = "free" | "premium" | "freemium";

export interface ToolDef {
  id: string;
  name: string;
  /** One-line value prop for cards. */
  tagline: string;
  /** Longer description for the hub and SEO. */
  description: string;
  href: string;
  icon: LucideIcon;
  tier: ToolTier;
  /** What is free vs. premium inside the tool (only for "freemium"). */
  tierNote?: string;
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
    tagline: "Log shadowing, volunteering and clinical hours as you go.",
    description:
      "Log each session with the organization, date, hours, supervisor and notes. Totals, a category breakdown and an activity heatmap update automatically, and you can export an AMCAS-ready summary or a CSV.",
    href: "/hours",
    icon: Clock,
    tier: "freemium",
    tierNote: "Logging, charts and export are free. Structured reflections on each session are Premium.",
  },
  {
    id: "opportunities",
    name: "Opportunity Search",
    tagline: "Find clinical volunteering and shadowing near you.",
    description:
      "Search hospitals, clinics, hospices and EMT programs by name, type and distance, then save the ones you want to track.",
    href: "/opportunities",
    icon: Search,
    tier: "free",
  },
  {
    id: "map",
    name: "Opportunity Map",
    tagline: "See every listing near you on one map.",
    description: "Browse opportunities on an interactive map, filter by radius and switch to just your saved places.",
    href: "/map",
    icon: Map,
    tier: "free",
  },
  {
    id: "costs",
    name: "Application Cost Calculator",
    tagline: "Estimate AMCAS, AACOMAS, TMDSAS and secondary fees.",
    description:
      "Enter how many MD, DO and Texas schools you plan to apply to and get an itemized estimate of primary, secondary, testing and interview costs, with or without AAMC Fee Assistance.",
    href: "/costs",
    icon: Calculator,
    tier: "free",
  },
  {
    id: "amcas",
    name: "AMCAS Activity Writer",
    tagline: "Draft 700-character Work & Activities descriptions.",
    description:
      "Add an activity, jot a few notes and generate a first draft of your 700-character description, plus 1,325-character Most Meaningful essays. Edit, copy and save drafts.",
    href: "/amcas",
    icon: FileText,
    tier: "premium",
  },
  {
    id: "competencies",
    name: "AAMC Competency Tracker",
    tagline: "See which of the 17 competencies your reflections cover.",
    description:
      "Maps the reflections you write in the hours tracker onto the 17 AAMC premed competencies and highlights the gaps.",
    href: "/competencies",
    icon: Target,
    tier: "premium",
  },
  {
    id: "secondaries",
    name: "Secondary Essay Coach",
    tagline: "Classify a prompt and find stories you can reuse.",
    description:
      "Paste a secondary prompt to see which common archetype it fits, pull matching moments from your own reflections and get a suggested outline.",
    href: "/secondaries",
    icon: PenTool,
    tier: "premium",
  },
];

export const getTool = (id: string): ToolDef | undefined => TOOLS.find((t) => t.id === id);
