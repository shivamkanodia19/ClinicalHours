import { AnalyticsHeader } from "@/components/analytics/AnalyticsHeader";
import { AdminFeedbackList } from "@/components/admin/AdminFeedbackList";
import { AdminHeardAbout } from "@/components/admin/AdminHeardAbout";

/** What students wrote ("What would you like to see?", the one-time ask, zero-result searches) and how they found us. */
export default function FeedbackPage() {
  return (
    <div className="space-y-6">
      <AnalyticsHeader title="Feedback" range={false} description="Free-response notes from students, newest first. Never shown outside the admin area." />
      <AdminFeedbackList />
      <AdminHeardAbout />
    </div>
  );
}
