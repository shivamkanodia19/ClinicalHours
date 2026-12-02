import { useQuery } from "@tanstack/react-query";
import { adminListFeedback } from "@/lib/feedbackApi";
import { AdminFeedbackList } from "./AdminFeedbackList";

/** Self-contained "Feedback" card for the admin student detail page. Renders nothing when the student sent none. */
export function StudentFeedbackList({ userId }: { userId: string }) {
  const any = useQuery({
    queryKey: ["admin-feedback", userId, null, false],
    queryFn: () => adminListFeedback({ userId }),
    staleTime: 30_000,
  });
  if (!any.data?.length) return null;
  return <AdminFeedbackList userId={userId} title="Feedback from this student" />;
}
