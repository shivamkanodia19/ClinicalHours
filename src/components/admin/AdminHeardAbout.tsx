import { centralStamp } from "@/lib/analytics/centralTime";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { decodeHeard, groupHeard, heardShortLabel } from "@/lib/heardAbout";
import { downloadCsv } from "@/lib/feedback";
import { safeCell } from "@/lib/tracker/csv";

interface HeardRow {
  answered_at: string | null;
  joined_at: string | null;
  heard_about: string;
}

const cell = (v: string) => `"${safeCell(v).replace(/"/g, '""')}"`;

/** "How did you hear about ClinicalHours?" by category, with the typed details under each. Internal/test accounts are left out by the RPC. */
export function AdminHeardAbout() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-heard-about"],
    queryFn: async () => {
      // admin_heard_about is not in the generated types yet.
      const { data, error } = await (supabase.rpc as unknown as (fn: string, args: object) => Promise<{ data: HeardRow[] | null; error: Error | null }>)(
        "admin_heard_about",
        { p_limit: 2000 },
      );
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 60_000,
  });

  const groups = useMemo(() => groupHeard(data ?? []), [data]);

  const csv = () => {
    const rows = [
      ["answered_at_ct", "joined_at_ct", "category", "detail"],
      ...(data ?? []).map((r) => {
        const v = decodeHeard(r.heard_about);
        return [centralStamp(r.answered_at), centralStamp(r.joined_at), v.key ? heardShortLabel(v.key) : "", v.detail];
      }),
    ];
    downloadCsv(rows.map((r) => r.map(cell).join(",")).join("\n"), "how-students-heard-about-us.csv");
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>How students heard about us</CardTitle>
        <CardDescription>
          By category, from the setup card and Settings. Internal and test accounts are not counted. {data ? `${data.length} answers.` : ""}{" "}
          {data && data.length > 0 && (
            <button type="button" className="link" onClick={csv}>
              Download CSV
            </button>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading && <p className="text-meta text-muted-foreground">Loading...</p>}
        {error && <p className="text-meta text-destructive">Couldn't load answers.</p>}
        {data && data.length === 0 && <p className="text-meta text-muted-foreground">No answers yet.</p>}
        {groups.length > 0 && (
          <ul className="max-h-96 divide-y divide-border overflow-y-auto text-ui">
            {groups.map((g) => (
              <li key={g.key} className="py-2">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="font-medium">{g.label}</span>
                  <span className="tabular-nums text-muted-foreground">{g.count}</span>
                </div>
                {g.details.length > 0 && (
                  <ul className="mt-1 space-y-0.5 pl-3 text-meta text-muted-foreground">
                    {g.details.map((d) => (
                      <li key={d.text} className="break-words">
                        {d.text}
                        {d.count > 1 ? ` (${d.count})` : ""}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
