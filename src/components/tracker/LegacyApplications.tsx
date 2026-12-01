import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { APPLICATION_STATUS_LABELS } from "@/types/positions";
import type { ApplicationStatus } from "@/types/positions";
import { applicationStatusClass, tagBase } from "@/components/dashboard/types";
import { cn } from "@/lib/utils";

interface LegacyItem {
  id: string;
  title: string;
  site: string;
  slug: string | null;
  status: ApplicationStatus;
  submittedAt: string;
}

// Application status labels (formerly on the My Applications page)
const LEGACY_STATUS: Record<string, ApplicationStatus> = {
  submitted: "new",
  in_review: "under_review",
  new: "new",
  under_review: "under_review",
  interview: "interview",
  accepted: "accepted",
  rejected: "rejected",
  waitlisted: "waitlisted",
};

const first = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));
type Rec = Record<string, unknown>;

/** Read-only list of applications made through the retired in-site flow. Renders nothing when there are none. */
export function LegacyApplications() {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["tracker-legacy-apps", user?.id],
    enabled: !!user,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<LegacyItem[]> => {
      const uid = user!.id;
      const [positionRes, legacyRes, hospitalRes] = await Promise.all([
        supabase
          .from("student_applications")
          .select(
            `id, status, submitted_at,
             hospital_positions ( title, hospital_pages:hospital_page_id ( opportunities:hospital_id (name, slug) ) )`,
          )
          .eq("student_id", uid),
        supabase.from("applications").select("id, status, created_at, opportunities (name, slug)").eq("student_id", uid),
        user!.email
          ? supabase
              .from("hospital_applications")
              .select("id, status, submitted_at, account:hospital_accounts(hospital:hospitals(name))")
              .or(`student_id.eq.${uid},applicant_email.eq.${user!.email}`)
          : Promise.resolve({ data: [] as unknown[], error: null }),
      ]);
      const out: LegacyItem[] = [];
      for (const row of (positionRes.data ?? []) as unknown as Rec[]) {
        const pos = first(row.hospital_positions as Rec | Rec[] | null);
        const page = first(pos?.hospital_pages as Rec | Rec[] | null | undefined);
        const opp = first(page?.opportunities as Rec | Rec[] | null | undefined);
        out.push({
          id: `p-${row.id}`,
          title: (pos?.title as string) || "Position",
          site: (opp?.name as string) || "Clinical site",
          slug: (opp?.slug as string | null) ?? null,
          status: LEGACY_STATUS[(row.status as string) || "new"] ?? "new",
          submittedAt: row.submitted_at as string,
        });
      }
      for (const row of (legacyRes.data ?? []) as unknown as Rec[]) {
        const opp = first(row.opportunities as Rec | Rec[] | null);
        out.push({
          id: `l-${row.id}`,
          title: "Application",
          site: (opp?.name as string) || "Clinical site",
          slug: (opp?.slug as string | null) ?? null,
          status: LEGACY_STATUS[row.status as string] ?? "new",
          submittedAt: row.created_at as string,
        });
      }
      for (const row of (hospitalRes.data ?? []) as Rec[]) {
        const account = first(row.account as Rec | Rec[] | null);
        const hospital = first(account?.hospital as Rec | Rec[] | null | undefined);
        out.push({
          id: `h-${row.id}`,
          title: "Application",
          site: (hospital?.name as string) || "Clinical site",
          slug: null,
          status: LEGACY_STATUS[row.status as string] ?? "new",
          submittedAt: row.submitted_at as string,
        });
      }
      return out.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    },
  });

  if (!data || data.length === 0) return null;
  return (
    <section aria-labelledby="legacy-apps-heading" className="mt-6">
      <h2 id="legacy-apps-heading" className="font-sans text-h4 font-semibold text-foreground">
        Applied on ClinicalHours
      </h2>
      <ul className="mt-2 divide-y divide-border rounded-lg border border-border bg-surface">
        {data.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-ui">
            <span className="min-w-0 flex-1">
              <span className="font-medium text-foreground">{a.title}</span>
              <span className="text-muted-foreground"> at </span>
              {a.slug ? (
                <Link to={`/opportunities/${a.slug}`} className="hover:underline">
                  {a.site}
                </Link>
              ) : (
                a.site
              )}
            </span>
            <span className="text-meta tabular-nums text-muted-foreground">{format(new Date(a.submittedAt), "MMM d, yyyy")}</span>
            <span className={cn(tagBase, applicationStatusClass[a.status] ?? applicationStatusClass.new)}>
              {APPLICATION_STATUS_LABELS[a.status] ?? a.status}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
