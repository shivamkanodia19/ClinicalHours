import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { hoursRowsToCsv } from "@/lib/hoursCsv";
import { displayName } from "@/components/opportunities/opportunityUtils";

/** "Download your hours first": one tap, used in the delete-account dialog. */
export function HoursCsvDownload() {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);

  const download = async () => {
    if (!user || busy) return;
    setBusy(true);
    const { data, error } = await fetchAllRows(() =>
      supabase
        .from("experience_entries")
        .select("entry_date, hours, activity_type, supervisor_name, moment, custom_organization_name, care_level, opportunities:opportunity_id (name)")
        .eq("user_id", user.id)
        .order("entry_date", { ascending: false })
        .order("id"),
    );
    setBusy(false);
    if (error) {
      toast.error("Couldn't prepare your hours. Try again.");
      return;
    }
    const rows = (data ?? []).map((r) => {
      const opp = Array.isArray(r.opportunities) ? r.opportunities[0] : r.opportunities;
      return {
        entry_date: r.entry_date,
        organization: (opp?.name ? displayName(opp.name) : "") || r.custom_organization_name || "Unnamed organization",
        activity_type: r.activity_type,
        hours: r.hours,
        supervisor_name: r.supervisor_name,
        care_level: r.care_level,
        moment: r.moment,
      };
    });
    const url = URL.createObjectURL(new Blob([hoursRowsToCsv(rows)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `clinical-hours-${new Date().toLocaleDateString("en-CA")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <p className="flex flex-wrap items-center gap-2 text-ui text-foreground">
      Download your hours first:
      <Button type="button" size="sm" variant="outline" onClick={() => void download()} disabled={busy}>
        <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Hours CSV
      </Button>
    </p>
  );
}
