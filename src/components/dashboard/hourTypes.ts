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

/** Chart colors per type, as token classes (teal family first, indigo second). */
export const HOUR_TYPE_COLOR: Record<string, string> = {
  clinical_volunteering: "bg-primary",
  shadowing: "bg-indigo",
  clinical_employment: "bg-success",
  volunteering: "bg-info",
  community_service: "bg-info",
  research: "bg-warning",
  teaching_tutoring: "bg-premium",
  leadership: "bg-premium",
  other: "bg-muted-foreground",
};
