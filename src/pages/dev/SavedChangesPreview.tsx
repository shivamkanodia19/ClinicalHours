import { PageShell } from "@/components/layout/PageShell";
import { SavedChangesView } from "@/components/dashboard/SavedChangesCard";
import type { SavedEvent } from "@/lib/savedAlerts";

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
const isoDay = (offset: number) => day(offset).slice(0, 10);

/** Sample events, never read from or written to the database. */
export const SAMPLE_SAVED_EVENTS: SavedEvent[] = [
  { id: "s1", opportunityId: "o1", fromStatus: "unknown", toStatus: "accepting", opensOn: null, checkedOn: isoDay(0), createdAt: day(0), seenAt: null, name: "Mercy General Hospital", slug: "mercy-general-hospital" },
  { id: "s2", opportunityId: "o2", fromStatus: "closed", toStatus: "opening_soon", opensOn: isoDay(21), checkedOn: isoDay(-1), createdAt: day(-1), seenAt: null, name: "Hope Community Clinic", slug: "hope-community-clinic" },
  { id: "s3", opportunityId: "o3", fromStatus: "accepting", toStatus: "closed", opensOn: null, checkedOn: isoDay(-2), createdAt: day(-2), seenAt: null, name: "Riverside Hospice", slug: "riverside-hospice" },
];

/** Dev-only (/dev/saved-changes-preview): the "Changes at your saved places" card with sample events, so it can be seen without writing test data to production. */
export default function SavedChangesPreview() {
  return (
    <PageShell>
      <h1 className="mb-4 font-sans text-h3 font-semibold">Saved changes preview (dev only, sample data)</h1>
      <div className="max-w-xl">
        <SavedChangesView events={SAMPLE_SAVED_EVENTS} />
      </div>
    </PageShell>
  );
}
