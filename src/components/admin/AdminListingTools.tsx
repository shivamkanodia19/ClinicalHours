import { centralDayOf } from "@/lib/analytics/centralTime";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  fetchAdminReports, fetchCheckRequests, fetchChecksUsage, setLiveChecks, type AdminReportRow,
} from "@/lib/stickiness/data";
import { SURVEY, answerLabel, csvCell, disagreesWithCrawler, type SurveyQuestion } from "@/lib/stickiness/logic";

/** Live "Ask us to check": today's use against the caps, the pause switch, and which places students ask about most. */
function LiveChecksCard() {
  const qc = useQueryClient();
  const usage = useQuery({ queryKey: ["admin-live-checks-usage"], queryFn: fetchChecksUsage, staleTime: 30_000, retry: false });
  const requests = useQuery({ queryKey: ["admin-check-requests"], queryFn: fetchCheckRequests, staleTime: 60_000, retry: false });
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => setLiveChecks(enabled),
    onSuccess: (enabled) => {
      toast.success(enabled ? "Live checks are on." : "Live checks are paused. Requests are queued instead.");
      void qc.invalidateQueries({ queryKey: ["admin-live-checks-usage"] });
    },
    onError: () => toast.error("Couldn't change the live-check switch."),
  });
  const u = usage.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Check requests</CardTitle>
        <CardDescription>
          Students tap "Ask us to check" on a listing. Live checks read the place's own page (no AI) within the daily cap; anything we can't run
          live is queued here for the crawler.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {usage.isError ? (
          <p className="text-meta text-muted-foreground">Usage isn't available yet (the stickiness migration may not be applied).</p>
        ) : u ? (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-ui">
            <span>
              Today: <strong className="tabular-nums">{u.day_used}</strong> of <span className="tabular-nums">{u.day_cap}</span> checks
            </span>
            <span>
              This hour: <strong className="tabular-nums">{u.hour_used}</strong> of <span className="tabular-nums">{u.hour_cap}</span>
            </span>
            {Object.keys(u.by_outcome ?? {}).length > 0 && (
              <span className="text-meta text-muted-foreground">
                {Object.entries(u.by_outcome).map(([k, v]) => `${k} ${v}`).join(" · ")}
              </span>
            )}
            <Button
              type="button"
              size="sm"
              variant={u.enabled ? "outline" : "default"}
              disabled={toggle.isPending}
              onClick={() => toggle.mutate(!u.enabled)}
            >
              {u.enabled ? "Pause live checks" : "Resume live checks"}
            </Button>
            {!u.enabled && <span className="text-meta text-destructive">Paused: new requests are queued.</span>}
          </div>
        ) : (
          <p className="text-meta text-muted-foreground">Loading…</p>
        )}

        <div>
          <h3 className="text-ui font-semibold">Most requested places (last 60 days, not yet handled)</h3>
          {requests.isError && <p className="text-meta text-muted-foreground">Couldn't load requests.</p>}
          {requests.data && requests.data.length === 0 && <p className="text-meta text-muted-foreground">No queued requests.</p>}
          {requests.data && requests.data.length > 0 && (
            <ul className="mt-1 max-h-72 divide-y divide-border overflow-y-auto text-ui">
              {requests.data.map((r) => (
                <li key={r.opportunity_id} className="flex flex-wrap items-baseline gap-x-3 py-1.5">
                  <span className="w-8 shrink-0 text-right font-semibold tabular-nums">{r.requests}</span>
                  <a href={r.slug ? `/opportunities/${r.slug}` : undefined} className="min-w-0 flex-1 truncate hover:underline">
                    {r.name}
                  </a>
                  <span className="text-meta text-muted-foreground">
                    {r.stored_pages > 0 ? `${r.stored_pages} page${r.stored_pages === 1 ? "" : "s"} stored` : "no page stored"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/** Student reports: every private survey answer, filterable, with a "disagrees with crawler" view and CSV. */
function StudentReportsCard() {
  const q = useQuery({ queryKey: ["admin-listing-reports"], queryFn: fetchAdminReports, staleTime: 60_000, retry: false });
  const [place, setPlace] = useState("");
  const [question, setQuestion] = useState<"all" | SurveyQuestion>("all");
  const [onlyDisagree, setOnlyDisagree] = useState(false);

  const rows = useMemo(() => {
    const needle = place.trim().toLowerCase();
    return (q.data ?? []).filter(
      (r) =>
        (question === "all" || r.question === question) &&
        (!needle || r.name.toLowerCase().includes(needle)) &&
        (!onlyDisagree || disagreesWithCrawler(r.question, r.answer, r.stored_status)),
    );
  }, [q.data, place, question, onlyDisagree]);

  const csv = () => {
    const head = ["updated_ct", "student", "place", "question", "answer", "crawler_status", "crawler_checked_on", "disagrees"];
    const body = rows.map((r: AdminReportRow) => [
      centralDayOf(r.updated_at),
      r.student ?? "",
      r.name,
      SURVEY[r.question]?.prompt ?? r.question,
      answerLabel(r.question, r.answer) || r.answer,
      r.stored_status ?? "",
      r.stored_checked_on ?? "",
      disagreesWithCrawler(r.question, r.answer, r.stored_status) ? "yes" : "",
    ]);
    const text = [head, ...body].map((line) => line.map(csvCell).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    a.download = "student-reports.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Student reports</CardTitle>
        <CardDescription>
          Private answers to "Are they taking volunteers right now?" and "How did you apply?". Only the team sees these.
          {q.data ? ` ${q.data.length} so far.` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {q.isError ? (
          <p className="text-meta text-muted-foreground">Reports aren't available yet (the stickiness migration may not be applied).</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <Input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Filter by place" aria-label="Filter by place" className="h-8 w-52" />
              <select
                value={question}
                onChange={(e) => setQuestion(e.target.value as "all" | SurveyQuestion)}
                aria-label="Filter by question"
                className="h-8 rounded-md border border-input bg-background px-2 text-ui"
              >
                <option value="all">Both questions</option>
                <option value="taking_volunteers">{SURVEY.taking_volunteers.prompt}</option>
                <option value="how_applied">{SURVEY.how_applied.prompt}</option>
              </select>
              <label className="flex items-center gap-1.5 text-ui">
                <input type="checkbox" checked={onlyDisagree} onChange={(e) => setOnlyDisagree(e.target.checked)} />
                Disagrees with crawler
              </label>
              <Button type="button" size="sm" variant="outline" onClick={csv} disabled={rows.length === 0}>
                Download CSV
              </Button>
            </div>
            {q.isLoading && <p className="text-meta text-muted-foreground">Loading…</p>}
            {q.data && rows.length === 0 && <p className="text-meta text-muted-foreground">No matching answers.</p>}
            {rows.length > 0 && (
              <div className="max-h-96 overflow-auto">
                <table className="w-full text-left text-ui">
                  <thead className="sticky top-0 bg-background text-meta text-muted-foreground">
                    <tr>
                      <th className="py-1 pr-3 font-medium">Date</th>
                      <th className="py-1 pr-3 font-medium">Student</th>
                      <th className="py-1 pr-3 font-medium">Place</th>
                      <th className="py-1 pr-3 font-medium">Question</th>
                      <th className="py-1 pr-3 font-medium">Answer</th>
                      <th className="py-1 font-medium">Crawler says</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {rows.map((r) => {
                      const bad = disagreesWithCrawler(r.question, r.answer, r.stored_status);
                      return (
                        <tr key={r.id} className={bad ? "bg-warning-soft" : undefined}>
                          <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums text-muted-foreground">{centralDayOf(r.updated_at)}</td>
                          <td className="max-w-[10rem] truncate py-1.5 pr-3">{r.student ?? "-"}</td>
                          <td className="max-w-[14rem] truncate py-1.5 pr-3">{r.name}</td>
                          <td className="py-1.5 pr-3">{r.question === "taking_volunteers" ? "Taking volunteers" : "How applied"}</td>
                          <td className="py-1.5 pr-3 font-medium">{answerLabel(r.question, r.answer) || r.answer}</td>
                          <td className="py-1.5">
                            {r.question === "taking_volunteers" ? (r.stored_status ?? "unknown") : <span className="text-muted-foreground">-</span>}
                            {bad && <span className="ml-1 text-meta font-medium">(differs)</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function AdminListingTools() {
  return (
    <>
      <LiveChecksCard />
      <StudentReportsCard />
    </>
  );
}
