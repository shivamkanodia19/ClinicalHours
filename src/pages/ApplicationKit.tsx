import { useEffect, useRef } from "react";
import { usePath } from "@/components/profile/usePath";
import { applicationSystem, usesAmcas } from "@/lib/path";
import { formatDisplayDate } from "@/lib/journal/dates";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { useAuth } from "@/hooks/useAuth";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageSkeleton } from "@/components/layout/Skeletons";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { trackFeature } from "@/lib/tracking";
import { formatHours } from "@/components/dashboard/goals";
import { useStudentProfile } from "@/components/profile/useStudentProfile";
import { SignInPrompt } from "@/components/profile/SignInPrompt";
import {
  dedupeContacts, formatDateRange, groupExperiences, humanizeType, isRealName, tallyBy, totalHours,
  type KitContact, type KitEntry,
} from "@/components/profile/profileLogic";

const AMCAS_MM_LIMIT = 1325;

interface KitJournal {
  id: string;
  title: string | null;
  body: string;
  entry_date: string;
  experience_label: string | null;
}

interface KitData {
  entries: KitEntry[];
  journal: KitJournal[];
  contacts: KitContact[];
}

async function loadKit(userId: string): Promise<KitData> {
  const [exp, jr, saved, tracker] = await Promise.all([
    fetchAllRows(() =>
      supabase
        .from("experience_entries")
        .select("activity_type, hours, entry_date, supervisor_name, custom_organization_name, opportunity_id")
        .eq("user_id", userId)
        .order("entry_date", { ascending: true })
        .order("id"),
    ),
    supabase
      .from("journal_entries")
      .select("id, title, body, entry_date, experience_label")
      .eq("user_id", userId)
      .eq("is_most_meaningful", true)
      .order("entry_date", { ascending: false })
      .limit(3),
    supabase
      .from("saved_opportunities")
      .select("contact_name, contact_email, opportunity_id")
      .eq("user_id", userId)
      .or("contact_name.not.is.null,contact_email.not.is.null"),
    supabase
      .from("tracker_items")
      .select("contact_name, contact_email, organization_name")
      .eq("user_id", userId)
      .or("contact_name.not.is.null,contact_email.not.is.null"),
  ]);
  if (exp.error) throw exp.error;

  const ids = new Set<string>();
  (exp.data ?? []).forEach((e) => e.opportunity_id && ids.add(e.opportunity_id));
  (saved.data ?? []).forEach((s) => s.opportunity_id && ids.add(s.opportunity_id));
  const names = new Map<string, string>();
  if (ids.size > 0) {
    const { data } = await supabase.from("opportunities").select("id, name").in("id", [...ids]);
    (data ?? []).forEach((o) => names.set(o.id, o.name));
  }

  const entries: KitEntry[] = (exp.data ?? []).map((e) => ({
    activity_type: e.activity_type,
    hours: e.hours,
    entry_date: e.entry_date,
    supervisor_name: e.supervisor_name,
    site: (e.opportunity_id && names.get(e.opportunity_id)) || e.custom_organization_name || "Other",
  }));

  const contacts = dedupeContacts([
    ...(saved.data ?? []).map((s) => ({ name: s.contact_name, email: s.contact_email, site: names.get(s.opportunity_id) ?? "Saved site" })),
    ...(tracker.data ?? []).map((t) => ({ name: t.contact_name, email: t.contact_email, site: t.organization_name })),
  ]);

  return { entries, journal: (jr.data ?? []) as KitJournal[], contacts };
}

function Hint({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <p className="text-ui text-muted-foreground">
      {children}{" "}
      <Link to={to} className="link print:hidden">
        Add it
      </Link>
    </p>
  );
}

function KitSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="break-inside-avoid space-y-1.5">
      <h2 className="border-b border-border pb-1 font-sans text-ui font-semibold text-foreground">{title}</h2>
      {children}
    </section>
  );
}

const ApplicationKit = () => {
  const path = usePath();
  const appName = applicationSystem(path).name;
  // Most Meaningful entries are an AMCAS idea; the journal hides them on other paths, so the kit does too.
  const showMeaningful = usesAmcas(path);
  const { user, isGuest, loading, isReady } = useAuth();
  const { profile } = useStudentProfile();
  const signedIn = !!user && !isGuest;
  const viewedRef = useRef(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["application-kit", user?.id],
    enabled: signedIn,
    queryFn: () => loadKit(user!.id),
  });

  useEffect(() => {
    if (data && !viewedRef.current) {
      viewedRef.current = true;
      trackFeature("application_kit", "viewed", {
        experiences: new Set(data.entries.map((e) => e.site)).size,
        most_meaningful: data.journal.length,
        contacts: data.contacts.length,
      });
    }
  }, [data]);

  if (loading || !isReady) return <PageSkeleton variant="list" />;

  const print = () => {
    trackFeature("application_kit", "printed");
    window.print();
  };

  const entries = data?.entries ?? [];
  const total = totalHours(entries);
  const byType = tallyBy(entries, (e) => humanizeType(e.activity_type));
  const bySite = tallyBy(entries, (e) => e.site);
  const experiences = groupExperiences(entries);
  const name = isRealName(profile?.full_name) ? profile!.full_name : null;

  return (
    <PageShell>
      <SEO title="Application kit" path="/kit" noindex />
      <style>{`@media print {
        header, footer, nav { display: none !important; }
        main { padding-top: 0 !important; padding-bottom: 0 !important; }
        body { background: #fff !important; }
        .kit-page { max-width: none !important; font-size: 11px; }
      }`}</style>
      <div className="kit-page max-w-3xl space-y-4">
        <div className="print:hidden">
          <PageHeader
            title="Application kit"
            description={`Your hours, experiences and supervisors on one page, ready for your advisor or ${appName}.`}
            actions={
              signedIn ? (
                <Button type="button" onClick={print} className="gap-1.5">
                  <Printer className="h-4 w-4" aria-hidden /> Print or save as PDF
                </Button>
              ) : undefined
            }
          />
        </div>

        {!signedIn ? (
          <SignInPrompt>Sign in to build your application kit from your logged hours.</SignInPrompt>
        ) : isLoading ? (
          <p className="text-ui text-muted-foreground">Building your kit…</p>
        ) : isError ? (
          <p className="text-ui text-muted-foreground">Could not load your kit. Refresh to try again.</p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1 border-b-2 border-foreground pb-2">
              <div>
                <h1 className="font-display text-h2 font-semibold text-foreground print:text-xl">{name ?? "Your name"}</h1>
                <p className="text-ui text-muted-foreground">
                  {[profile?.university, profile?.graduation_year ? `Class of ${profile.graduation_year}` : null, profile?.application_cycle ? `Applying ${profile.application_cycle}` : null]
                    .filter(Boolean)
                    .join(" · ") || "School, class year and application year not set"}
                </p>
              </div>
              <p className="text-ui tabular-nums text-foreground">
                <span className="font-semibold">{formatHours(total)}</span> total hours
              </p>
            </div>
            {(!name || !profile?.university || !profile?.graduation_year) && (
              <p className="text-ui text-muted-foreground print:hidden">
                Missing details? Fill them in under{" "}
                <Link to="/settings?tab=profile" className="link">Settings</Link>.
              </p>
            )}

            <KitSection title="Hours">
              {entries.length === 0 ? (
                <Hint to="/hours">No hours logged yet.</Hint>
              ) : (
                <div className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
                  <dl className="space-y-0.5">
                    <dt className="text-meta font-medium text-muted-foreground">By type</dt>
                    {byType.map((t) => (
                      <dd key={t.label} className="flex justify-between gap-3 text-ui">
                        <span>{t.label}</span>
                        <span className="tabular-nums">{t.hours}</span>
                      </dd>
                    ))}
                  </dl>
                  <dl className="space-y-0.5">
                    <dt className="text-meta font-medium text-muted-foreground">By site</dt>
                    {bySite.map((t) => (
                      <dd key={t.label} className="flex justify-between gap-3 text-ui">
                        <span className="truncate">{t.label}</span>
                        <span className="tabular-nums">{t.hours}</span>
                      </dd>
                    ))}
                  </dl>
                </div>
              )}
            </KitSection>

            <KitSection title="Experiences">
              {experiences.length === 0 ? (
                <Hint to="/hours">Experiences appear here once you log hours.</Hint>
              ) : (
                <ul className="space-y-1.5">
                  {experiences.map((x) => (
                    <li key={x.site} className="break-inside-avoid text-ui">
                      <div className="flex justify-between gap-3">
                        <span className="font-medium text-foreground">{x.site}</span>
                        <span className="shrink-0 tabular-nums">{formatHours(x.hours)} hrs</span>
                      </div>
                      <p className="text-meta text-muted-foreground">
                        {formatDateRange(x.firstDate, x.lastDate)}
                        {x.types.length > 0 ? ` · ${x.types.map(humanizeType).join(", ")}` : ""}
                        {x.supervisor ? ` · Supervisor: ${x.supervisor}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              {experiences.length > 0 && experiences.some((x) => !x.supervisor) && (
                <p className="text-meta text-muted-foreground print:hidden">
                  Some experiences have no supervisor. Add one when you <Link to="/hours" className="link">log hours</Link>.
                </p>
              )}
            </KitSection>

            {showMeaningful && (
            <KitSection title="Most Meaningful entries">
              {(data?.journal.length ?? 0) === 0 ? (
                <Hint to="/journal">Mark up to 3 journal entries as Most Meaningful.</Hint>
              ) : (
                <ul className="space-y-2">
                  {data!.journal.map((j) => {
                    const len = j.body.trim().length;
                    return (
                      <li key={j.id} className="break-inside-avoid text-ui">
                        <div className="flex justify-between gap-3">
                          <span className="font-medium text-foreground">{j.title?.trim() || j.experience_label || "Untitled entry"}</span>
                          <span className={len > AMCAS_MM_LIMIT ? "shrink-0 tabular-nums text-destructive" : "shrink-0 tabular-nums text-muted-foreground"}>
                            {len.toLocaleString()} / {AMCAS_MM_LIMIT.toLocaleString()} chars
                          </span>
                        </div>
                        <p className="text-meta text-muted-foreground">
                          {formatDisplayDate(j.entry_date)}
                          {j.experience_label && j.title ? ` · ${j.experience_label}` : ""}
                        </p>
                        <p className="mt-0.5 line-clamp-3 whitespace-pre-line text-meta text-foreground print:line-clamp-none">{j.body}</p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </KitSection>
            )}

            <KitSection title="Contacts">
              {(data?.contacts.length ?? 0) === 0 ? (
                <Hint to="/tracker">Supervisor and site contacts you add in the tracker show up here.</Hint>
              ) : (
                <ul className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
                  {data!.contacts.map((c) => (
                    <li key={`${c.name}|${c.email}`} className="break-inside-avoid text-ui">
                      <span className="font-medium text-foreground">{c.name || c.email}</span>
                      <span className="text-muted-foreground"> · {c.site}</span>
                      {c.name && c.email && <p className="text-meta text-muted-foreground">{c.email}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </KitSection>
          </div>
        )}
      </div>
    </PageShell>
  );
};

export default ApplicationKit;
