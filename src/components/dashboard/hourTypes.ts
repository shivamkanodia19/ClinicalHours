import { ACTIVITY_TYPE_LABELS } from "@/lib/premium";

/** Activity types offered in the hour tracker, with their AMCAS Work & Activities category. */
export const HOUR_TYPES: { value: string; label: string; amcas: string }[] = [
  { value: "clinical_volunteering", label: "Clinical volunteering", amcas: "Community Service/Volunteer - Medical/Clinical" },
  { value: "shadowing", label: "Shadowing", amcas: "Physician Shadowing/Clinical Observation" },
  { value: "clinical_employment", label: "Paid clinical work", amcas: "Paid Employment - Medical/Clinical" },
  { value: "volunteering", label: "Non-clinical volunteering", amcas: "Community Service/Volunteer - Not Medical/Clinical" },
  { value: "community_service", label: "Community service", amcas: "Community Service/Volunteer - Not Medical/Clinical" },
  { value: "research", label: "Research", amcas: "Research/Lab" },
  { value: "teaching_tutoring", label: "Teaching / tutoring", amcas: "Teaching/Tutoring/Teaching Assistant" },
  { value: "leadership", label: "Leadership", amcas: "Leadership - Not Listed Elsewhere" },
  { value: "other", label: "Other", amcas: "Other" },
];

const BY_VALUE = new Map(HOUR_TYPES.map((t) => [t.value, t]));

export function hourTypeLabel(value: string | null | undefined): string {
  if (!value) return "Clinical volunteering";
  return (
    BY_VALUE.get(value)?.label ??
    (ACTIVITY_TYPE_LABELS as Record<string, string>)[value] ??
    value.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())
  );
}

export function amcasCategory(value: string | null | undefined): string {
  return BY_VALUE.get(value ?? "clinical_volunteering")?.amcas ?? "Other";
}

/**
 * Data colors per type, from the logo swirl (spec 8: the brand motif becomes data).
 * Decoration and data only, never text. `HOUR_TYPE_STROKE` is the same palette for SVG strokes.
 */
export const HOUR_TYPE_COLOR: Record<string, string> = {
  clinical_volunteering: "bg-brand-coral",
  shadowing: "bg-chart-2",
  clinical_employment: "bg-chart-5",
  volunteering: "bg-sky",
  community_service: "bg-sky",
  research: "bg-sand",
  teaching_tutoring: "bg-peach",
  leadership: "bg-peach",
  other: "bg-border-strong",
};

export const HOUR_TYPE_STROKE: Record<string, string> = {
  clinical_volunteering: "hsl(var(--brand-coral))",
  shadowing: "hsl(var(--chart-2))",
  clinical_employment: "hsl(var(--chart-5))",
  volunteering: "hsl(var(--sky))",
  community_service: "hsl(var(--sky))",
  research: "hsl(var(--sand))",
  teaching_tutoring: "hsl(var(--peach))",
  leadership: "hsl(var(--peach))",
  other: "hsl(var(--border-strong))",
};
