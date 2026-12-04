import { AnalyticsHeader } from "@/components/analytics/AnalyticsHeader";
import AdminEmailTab from "@/components/admin/AdminEmailTab";

/**
 * Student analytics > Email. Uses the same sender as Admin > Email (send-announcement): verified
 * updates.clinicalhours.org domain, opted-in students only, unsubscribe link, resumes across days.
 */
export default function EmailPage() {
  return (
    <div className="space-y-6">
      <AnalyticsHeader title="Email" range={false} description="Write, preview, send yourself a test, then send to students in daily batches." />
      <AdminEmailTab />
    </div>
  );
}
