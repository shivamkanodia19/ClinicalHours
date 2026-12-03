import { Link, useSearchParams } from "react-router-dom";
import { AnalyticsHeader } from "@/components/analytics/AnalyticsHeader";
import { AdminFeedbackList } from "@/components/admin/AdminFeedbackList";
import { AdminHeardAbout } from "@/components/admin/AdminHeardAbout";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What students wrote ("What would you like to see?", the one-time ask, zero-result searches) and how they found us. */
export default function FeedbackPage() {
  const [params] = useSearchParams();
  const raw = params.get("student");
  const student = raw && UUID.test(raw) ? raw : undefined;
  return (
    <div className="space-y-6">
      <AnalyticsHeader title="Feedback" range={false} description="Free-response notes from students, newest first. Never shown outside the admin area." />
      {student && (
        <p className="text-sm text-muted-foreground">
          Showing one student's notes.{" "}
          <Link to="/analytics/feedback" className="font-medium text-foreground hover:text-brand-soft">
            Show everyone
          </Link>{" "}
          ·{" "}
          <Link to={`/analytics/students/${student}`} className="font-medium text-foreground hover:text-brand-soft">
            Open their profile
          </Link>
        </p>
      )}
      <AdminFeedbackList userId={student} title={student ? "Feedback from this student" : "Feedback"} />
      {!student && <AdminHeardAbout />}
    </div>
  );
}
