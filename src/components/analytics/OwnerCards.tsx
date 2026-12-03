import { BarList } from "@/components/analytics/BarList";
import { BodySkeleton, EmptyNote, ReportCard, ReportError, ReportState } from "@/components/analytics/ReportCard";
import type { AccountBreakdown } from "@/lib/analytics/api";
import { CHANNEL_LABELS } from "@/lib/analytics/definitions";
import { fmtInt, fmtPct, safeRatio } from "@/lib/analytics/format";
import { useAccountBreakdown, useDashboardExtras, useMcpUsage } from "@/lib/analytics/hooks";
import { useAnalyticsRange } from "@/lib/analytics/range";
import { heardShortLabel, type HeardKey } from "@/lib/heardAbout";

export const STUDENT_COUNT_NOTE =
  "Students are real student accounts: every account with a profile, minus admins and moderators, hospital and clinic staff, and test or internal email addresses. Those are excluded from every number on these pages.";

const ROWS: { key: keyof AccountBreakdown; label: string }[] = [
  { key: "admins_moderators", label: "Admins and moderators" },
  { key: "hospital_clinic_staff", label: "Hospital and clinic staff" },
  { key: "test_or_internal_email", label: "Test and internal email addresses" },
  { key: "excluded_list", label: "Other accounts on the exclusion list" },
];

/** Why the student count is lower than the number of accounts. */
export function AccountsCard() {
  const q = useAccountBreakdown();
  return (
    <ReportCard
      title="Student accounts"
      info={STUDENT_COUNT_NOTE}
      description="Total students (excludes staff, admins, test)"
      bodyClassName="px-5 pb-5 pt-3"
    >
      <ReportState query={q} skeleton={<BodySkeleton rows={4} />}>
        {(d) => (
          <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-start">
            <div>
              <p className="font-display text-4xl font-semibold tabular-nums tracking-tight">{fmtInt(d.students)}</p>
              <p className="text-sm text-muted-foreground">students</p>
            </div>
            <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              <div className="flex justify-between gap-3 sm:col-span-2">
                <dt className="text-muted-foreground">All accounts with a profile</dt>
                <dd className="tabular-nums">{fmtInt(d.accounts)}</dd>
              </div>
              {ROWS.map((r) => (
                <div key={r.key} className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">minus {r.label.toLowerCase()}</dt>
                  <dd className="tabular-nums">{fmtInt(d[r.key] as number)}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-3 sm:col-span-2 border-t border-border/60 pt-1 font-medium">
                <dt>Students</dt>
                <dd className="tabular-nums">{fmtInt(d.students)}</dd>
              </div>
              <div className="flex justify-between gap-3 sm:col-span-2 text-xs text-muted-foreground">
                <span>
                  {fmtInt(d.students_email_confirmed)} confirmed their email · {fmtInt(d.students_never_signed_in)} never signed in ·{" "}
                  {fmtInt(d.students_onboarded)} finished onboarding
                </span>
              </div>
            </dl>
          </div>
        )}
      </ReportState>
    </ReportCard>
  );
}

const SOURCE_LABELS: Record<string, string> = { ...CHANNEL_LABELS, not_recorded: "Not recorded (before first-touch capture)" };

/** Sign-ups in the range by the first-touch source saved on the profile. */
export function SignupSourcesCard() {
  const { range } = useAnalyticsRange();
  const q = useDashboardExtras(range);
  return (
    <ReportCard
      title="Sign-ups by first-touch source"
      info="Where each new student came from on their first visit: the referrer host and UTM tags saved on the profile at sign-up (profiles.signup_referrer_host and signup_source). 'Not recorded' means the account was created before this was captured or the browser sent nothing. 'Direct' means no referrer and no UTM, which includes apps that hide the referrer."
      description="New students in this range"
      bodyClassName="px-4 pb-4 pt-4"
    >
      <ReportState query={q} skeleton={<BodySkeleton rows={4} />}>
        {(d) => (
          <div className="space-y-4">
            <BarList
              rows={d.signup_sources.by_channel}
              rowKey={(r) => r.channel}
              label={(r) => SOURCE_LABELS[r.channel] ?? r.channel}
              labelHeader="Source"
              columns={[
                { key: "n", label: "Students", value: (r) => r.count },
                { key: "pct", label: "Share", value: (r) => safeRatio(r.count, d.signup_sources.total), format: (n) => fmtPct(n, 0), hideOnMobile: true },
              ]}
              empty={<EmptyNote>No sign-ups in this range.</EmptyNote>}
            />
            {d.signup_sources.by_referrer.length > 0 && (
              <BarList
                rows={d.signup_sources.by_referrer}
                rowKey={(r) => r.host}
                label={(r) => r.host}
                labelHeader="Referrer host"
                columns={[{ key: "n", label: "Students", value: (r) => r.count }]}
              />
            )}
          </div>
        )}
      </ReportState>
    </ReportCard>
  );
}

const HEARD_KEYS = new Set(["google_search", "ai_assistant", "friend_classmate", "advisor_professor", "club_org", "social_media", "school_website", "other"]);

/** "How did you find us" answers, grouped by category with the typed detail under each. */
export function HeardAboutCard() {
  const { range } = useAnalyticsRange();
  const q = useDashboardExtras(range);
  return (
    <ReportCard
      title="How students heard about us"
      info="Answers to the 'How did you find ClinicalHours?' question, grouped by choice (all students, not limited to the date range). The question is recent, so most students have not answered; read the shares as a sample, not the whole base. Typed details such as 'Claude' sit under their choice."
      description={q.data ? `${fmtInt(q.data.heard_about.answered)} of ${fmtInt(q.data.heard_about.students)} students have answered` : undefined}
      bodyClassName="px-4 pb-4 pt-4"
    >
      <ReportState query={q} skeleton={<BodySkeleton rows={4} />}>
        {(d) =>
          d.heard_about.by_category.length === 0 ? (
            <EmptyNote>No answers yet.</EmptyNote>
          ) : (
            <ul className="space-y-2 text-sm">
              {d.heard_about.by_category.map((c) => (
                <li key={c.category}>
                  <div className="flex justify-between gap-3">
                    <span className="text-foreground">{HEARD_KEYS.has(c.category) ? heardShortLabel(c.category as HeardKey) : c.category}</span>
                    <span className="tabular-nums">{fmtInt(c.count)}</span>
                  </div>
                  {c.details.length > 0 && (
                    <p className="text-xs text-muted-foreground">{c.details.map((x) => `${x.detail} (${x.count})`).join(", ")}</p>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </ReportState>
    </ReportCard>
  );
}

const STATUS_LABELS: [string, string][] = [
  ["accepting", "Taking applications"],
  ["rolling", "Rolling applications"],
  ["opening_soon", "Opening soon"],
  ["closed", "Closed"],
];

/** What the directory holds and how much of it has the contact data students need. */
export function DirectoryQualityCard() {
  const { range } = useAnalyticsRange();
  const q = useDashboardExtras(range);
  return (
    <ReportCard
      title="Directory data quality"
      info="Counts of visible listings (hidden ones are left out). Apply link: the crawler found an application page or link. Volunteer email: a role mailbox such as volunteer@ saved from the listing's page, or an email on the listing itself. Status: the application status shown to students; listings with no confirmed status say 'not confirmed yet'."
      description={q.data ? `${fmtInt(q.data.directory.shown)} visible listings · ${fmtInt(q.data.directory.hidden)} hidden` : undefined}
      bodyClassName="px-4 pb-4 pt-4"
    >
      <ReportState query={q} skeleton={<BodySkeleton rows={5} />}>
        {(d) => {
          const total = d.directory.shown;
          const known = STATUS_LABELS.reduce((n, [k]) => n + (d.directory.status[k] ?? 0), 0);
          const rows = [
            { k: "apply", label: "Has an apply link", n: d.directory.with_apply_link },
            { k: "email", label: "Has a volunteer email", n: d.directory.with_volunteer_email },
            ...STATUS_LABELS.map(([k, label]) => ({ k, label: `Status: ${label}`, n: d.directory.status[k] ?? 0 })),
            { k: "none", label: "Status: not confirmed yet", n: Math.max(0, total - known) },
          ];
          return (
            <BarList
              rows={rows}
              rowKey={(r) => r.k}
              label={(r) => r.label}
              labelHeader="Listings with"
              columns={[
                { key: "n", label: "Listings", value: (r) => r.n },
                { key: "pct", label: "Share", value: (r) => safeRatio(r.n, total), format: (n) => fmtPct(n, 1), hideOnMobile: true },
              ]}
            />
          );
        }}
      </ReportState>
    </ReportCard>
  );
}

/** Activation across all students: did they save a place or log hours. */
export function ActivationCard() {
  const { range } = useAnalyticsRange();
  const q = useDashboardExtras(range);
  return (
    <ReportCard
      title="Activation, all students"
      info="Share of all students (not limited to the date range) who have saved at least one place, logged at least one hours entry, or done either. The date-range activation funnel on this page covers only people who signed up in the range."
      bodyClassName="px-4 pb-4 pt-4"
    >
      <ReportState query={q} skeleton={<BodySkeleton rows={3} />}>
        {(d) => {
          const a = d.activation;
          const rows = [
            { k: "saved", label: "Saved a place", n: a.saved_a_place },
            { k: "hours", label: "Logged hours", n: a.logged_hours },
            { k: "either", label: "Saved a place or logged hours", n: a.saved_or_logged },
          ];
          return (
            <BarList
              rows={rows}
              rowKey={(r) => r.k}
              label={(r) => r.label}
              labelHeader={`Of ${fmtInt(a.students)} students`}
              columns={[
                { key: "n", label: "Students", value: (r) => r.n },
                { key: "pct", label: "Share", value: (r) => safeRatio(r.n, a.students), format: (n) => fmtPct(n, 1), hideOnMobile: true },
              ]}
            />
          );
        }}
      </ReportState>
    </ReportCard>
  );
}

/** Connector (MCP) usage. Super admin only: other admins do not see the card. */
export function ConnectorUsageCard() {
  const q = useMcpUsage(30);
  const forbidden = q.isError && !!q.error && typeof q.error === "object" && "kind" in q.error && (q.error as { kind: string }).kind === "forbidden";
  if (forbidden) return null;
  return (
    <ReportCard
      title="AI connector usage"
      info="Tool calls made by AI assistants through the ClinicalHours connector, last 30 Central-time days (today included). One row per call; no IP address or account is stored. Most calls carry no client name, so the client is a guess from the user agent. Super admins only."
      description={q.data ? `${fmtInt(q.data.total_calls)} calls in ${q.data.days} days` : undefined}
      bodyClassName="px-4 pb-4 pt-4"
    >
      {q.isError && !q.data ? (
        <ReportError error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <ReportState query={q} skeleton={<BodySkeleton rows={4} />} isEmpty={(d) => d.total_calls === 0} empty={<EmptyNote>No connector calls in this period.</EmptyNote>}>
          {(d) => (
            <div className="space-y-4">
              <BarList
                rows={d.by_tool}
                rowKey={(r) => r.tool}
                label={(r) => r.tool}
                labelHeader="Tool"
                columns={[
                  { key: "calls", label: "Calls", value: (r) => r.calls },
                  { key: "empty", label: "No results", value: (r) => r.empty, hideOnMobile: true },
                ]}
              />
              <BarList
                rows={d.by_client}
                rowKey={(r) => r.client}
                label={(r) => r.client}
                labelHeader="Client"
                columns={[{ key: "calls", label: "Calls", value: (r) => r.calls }]}
                limit={6}
              />
              {d.top_queries.length > 0 && (
                <BarList
                  rows={d.top_queries.slice(0, 8)}
                  rowKey={(r) => r.query_prefix}
                  label={(r) => r.query_prefix}
                  labelHeader="Top searches (first 80 characters)"
                  columns={[{ key: "calls", label: "Calls", value: (r) => r.calls }]}
                />
              )}
            </div>
          )}
        </ReportState>
      )}
    </ReportCard>
  );
}
