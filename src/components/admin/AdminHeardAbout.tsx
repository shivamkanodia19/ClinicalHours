import { useQuery } from "@tanstack/react-query";
import { csvQuote } from "@/lib/csvSafe";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface HeardRow {
  answered_at: string | null;
  joined_at: string | null;
  heard_about: string;
}

/** Free-text answers to "How did you hear about ClinicalHours?", newest first. */
export function AdminHeardAbout() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-heard-about"],
    queryFn: async () => {
      // admin_heard_about is not in the generated types yet.
      const { data, error } = await (supabase.rpc as unknown as (fn: string, args: object) => Promise<{ data: HeardRow[] | null; error: Error | null }>)(
        "admin_heard_about",
        { p_limit: 500 },
      );
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 60_000,
  });

  const csv = () => {
    const rows = [["answered_at", "joined_at", "heard_about"], ...(data ?? []).map((r) => [r.answered_at ?? "", r.joined_at ?? "", r.heard_about])];
    const text = rows.map((r) => r.map(csvQuote).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    a.download = "how-students-heard-about-us.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>How students heard about us</CardTitle>
        <CardDescription>
          Free-text answers from the setup dialog. {data ? `${data.length} so far.` : ""}{" "}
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
        {data && data.length > 0 && (
          <ul className="max-h-80 divide-y divide-border overflow-y-auto text-ui">
            {data.map((r, i) => (
              <li key={i} className="flex gap-4 py-2">
                <span className="w-24 shrink-0 text-meta text-muted-foreground">{(r.answered_at ?? r.joined_at ?? "").slice(0, 10)}</span>
                <span className="break-words">{r.heard_about}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
