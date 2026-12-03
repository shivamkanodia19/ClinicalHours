import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { fetchStudentSurvey } from "@/lib/stickiness/data";
import { SURVEY, answerLabel, isSurveyQuestion } from "@/lib/stickiness/logic";
import { fmtDate } from "@/lib/analytics/format";
import { CollapsibleCard } from "./StudentWorkspaceSections";

/**
 * "Survey answers": what this student told us about places (taking volunteers? how did you apply?). Admin only, read through
 * admin_student_survey (a separate query, so admin_get_student_workspace is unchanged). Never shown to other students.
 */
export function StudentSurveyCard({ userId }: { userId: string }) {
  const q = useQuery({
    queryKey: ["admin-student-survey", userId],
    queryFn: () => fetchStudentSurvey(userId),
    staleTime: 60_000,
    retry: false,
  });
  const rows = (q.data ?? []).filter((r) => isSurveyQuestion(r.question));
  const byPlace = new Map<string, typeof rows>();
  for (const r of rows) byPlace.set(r.opportunity_id, [...(byPlace.get(r.opportunity_id) ?? []), r]);

  return (
    <CollapsibleCard title="Survey answers" meta={q.data ? `${rows.length} answers` : undefined} defaultOpen={false}>
      {q.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {q.isError && <p className="text-sm text-muted-foreground">Survey answers aren't available yet.</p>}
      {q.data && rows.length === 0 && <p className="text-sm text-muted-foreground">No survey answers from this student.</p>}
      {byPlace.size > 0 && (
        <ul className="divide-y divide-border">
          {[...byPlace.values()].map((list) => (
            <li key={list[0].opportunity_id} className="py-2">
              <p className="text-sm font-medium">
                {list[0].slug ? (
                  <Link to={`/opportunities/${list[0].slug}`} className="hover:underline">
                    {list[0].name}
                  </Link>
                ) : (
                  list[0].name
                )}
              </p>
              <dl className="mt-1 space-y-0.5 text-sm">
                {list.map((r) => (
                  <div key={r.id} className="flex flex-wrap gap-x-2">
                    <dt className="text-muted-foreground">{SURVEY[r.question].prompt}</dt>
                    <dd>
                      {answerLabel(r.question, r.answer) || r.answer}
                      <span className="ml-2 text-xs text-muted-foreground">{fmtDate(r.updated_at)}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </CollapsibleCard>
  );
}
