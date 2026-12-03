import { useMemo } from "react";
import { AnalyticsHeader } from "@/components/analytics/AnalyticsHeader";
import { BarList, type BarListColumn } from "@/components/analytics/BarList";
import { FunnelBars } from "@/components/analytics/FunnelBars";
import { AccountWallCard } from "@/components/analytics/AccountWallCard";
import { KpiCard } from "@/components/analytics/KpiCard";
import { BodySkeleton, EmptyNote, ReportCard, ReportState } from "@/components/analytics/ReportCard";
import { TrendChart } from "@/components/analytics/TrendChart";
import { Skeleton } from "@/components/ui/skeleton";
import type { RankedListing } from "@/lib/analytics/api";
import { fmtDate, fmtInt, fmtPct, fmtRelative, safeRatio } from "@/lib/analytics/format";
import { centralMidnightIso } from "@/lib/analytics/centralTime";
import {
  activationSteps,
  breakdownRows,
  fillRows,
  groupFeatureActions,
  listingStatusLabel,
  signupsByWeek,
  week2Headline,
  type BreakdownRow,
  type FillRow,
  type SignupBucket,
} from "@/lib/analytics/growth";
import { useChartGaps, useGrowth, useGrowthBreakdown, useListingHealth, useProductUsage } from "@/lib/analytics/hooks";
import { useAnalyticsRange } from "@/lib/analytics/range";

const FEATURES: { key: string; label: string; note: string }[] = [
  { key: "saves", label: "Saved places", note: "Rows added to a student's saved list in the range." },
  { key: "hours", label: "Hours logged", note: "Hour-tracker entries created in the range (entries, not hours)." },
  { key: "journal", label: "Journal entries", note: "Journal entries created in the range." },
  { key: "tracker", label: "Tracker rows", note: "Application tracker rows created in the range." },
  { key: "reminders", label: "Reminders set", note: "Reminders created in the range." },
  { key: "imports", label: "Imports (CSV or pasted notes)", note: "Tracker CSV imports and journal imports, from tracked events." },
  { key: "llm_prompt_copies", label: "AI prompt copies", note: "Times a student copied the 'format with ChatGPT or Claude' prompt, from tracked events." },
  { key: "tour_started", label: "Product tour started", note: "Tour starts from tracked events." },
  { key: "tour_finished", label: "Product tour finished", note: "Tour completions from tracked events." },
];

const listingCols = (countLabel: string, peopleLabel: string): BarListColumn<RankedListing>[] => [
  { key: "count", label: countLabel, value: (r) => r.count },
  { key: "people", label: peopleLabel, value: (r) => r.people, hideOnMobile: true },
];

const bucketCols: BarListColumn<SignupBucket>[] = [
  { key: "total", label: "Total", value: (r) => r.total },
  { key: "google", label: "Google", value: (r) => r.google },
  { key: "email", label: "Email", value: (r) => r.email },
];

const fillCols: BarListColumn<FillRow>[] = [
  { key: "pct", label: "Filled", value: (r) => r.rate, format: (n) => fmtPct(n, 0) },
  { key: "n", label: "Students", value: (r) => r.filled, hideOnMobile: true },
];

const pct = (v: number | null) => fmtPct(v, 0);

/** One row per segment: how many signed up, then the share who reached each step. Sample sizes stay visible. */
function BreakdownTable({ rows, firstHeader }: { rows: BreakdownRow[]; firstHeader: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th scope="col" className="px-1 pb-1 text-left font-medium">{firstHeader}</th>
            <th scope="col" className="px-2 pb-1 text-right font-medium">Signed up</th>
            <th scope="col" className="px-2 pb-1 text-right font-medium">Onboarded</th>
            <th scope="col" className="px-2 pb-1 text-right font-medium">Saved</th>
            <th scope="col" className="px-2 pb-1 text-right font-medium">Hours</th>
            <th scope="col" className="px-2 pb-1 text-right font-medium">Journal</th>
            <th scope="col" className="px-2 pb-1 text-right font-medium">Back 7d+</th>
            <th scope="col" className="px-1 pb-1 text-right font-medium">Week 2</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-border/60">
              <th scope="row" className="px-1 py-2 text-left font-normal text-foreground">{r.label}</th>
              <td className="px-2 py-2 text-right tabular-nums">{fmtInt(r.signedUp)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{pct(r.onboarded)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{pct(r.saved)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{pct(r.hours)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{pct(r.journal)}</td>
              <td className="px-2 py-2 text-right tabular-nums" title={`Out of ${fmtInt(r.returnedEligible)} signed up 7+ days ago`}>{pct(r.returned)}</td>
              <td className="px-1 py-2 text-right tabular-nums" title={`Out of ${fmtInt(r.week2Eligible)} signed up 14+ days ago`}>{pct(r.week2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FeatureGroupRows({ feature, uses, actions }: { feature: string; uses: number; actions: { action: string; count: number; users: number }[] }) {
  return (
    <>
      <tr className="border-t border-border/60 bg-muted/30">
        <th scope="row" className="px-5 py-1.5 text-left font-medium text-foreground">{feature}</th>
        <td className="px-2 py-1.5 text-right tabular-nums">{fmtInt(uses)}</td>
        <td className="px-5 py-1.5" />
      </tr>
      {actions.map((a) => (
        <tr key={a.action}>
          <td className="py-1 pl-9 pr-2 text-left text-muted-foreground">{a.action}</td>
          <td className="px-2 py-1 text-right tabular-nums">{fmtInt(a.count)}</td>
          <td className="px-5 py-1 text-right tabular-nums text-muted-foreground">{fmtInt(a.users)}</td>
        </tr>
      ))}
    </>
  );
}

function listingName(r: RankedListing) {
  if (!r.name) return "Unknown listing";
  const where = [r.city, r.state].filter(Boolean).join(", ");
  return where ? `${r.name} (${where})` : r.name;
}

export default function GrowthPage() {
  const { range } = useAnalyticsRange();
  const growth = useGrowth(range);
  const usage = useProductUsage(range);
  const breakdown = useGrowthBreakdown(range);
  const week2 = week2Headline(breakdown.data?.segments ?? []);
  const listings = useListingHealth();
  const gaps = useChartGaps();
  const g = growth.data;

  const series = useMemo(() => {
    const daily = g?.signups.daily ?? [];
    const point = (day: string, value: number) => ({ bucket: centralMidnightIso(day), value });
    return [
      { key: "google", label: "Google", data: daily.map((d) => point(d.day, d.google)), color: 1 as const },
      { key: "email", label: "Email", data: daily.map((d) => point(d.day, d.email)), color: 2 as const },
    ];
  }, [g]);
  const weeks = useMemo(() => signupsByWeek(g?.signups.daily ?? []), [g]);

  return (
    <div className="space-y-6">
      <AnalyticsHeader
        title="Growth & usage"
        description="Who signed up, how far they got, what they use, and whether the listings are healthy. Test and staff accounts are excluded."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KpiCard
          label="Returned in week 2"
          loading={!breakdown.data}
          value={fmtPct(week2.rate, 0)}
          current={null}
          previous={null}
          definition="Of students who signed up in the range at least 14 days ago: the share who did anything signed in (a sign-in, a tracked event, a save, an hours entry or a journal entry) between 7 and 14 days after signing up. Tracked events do not exist for 2026-10-30 to 11-24, so October sign-ups are understated."
          sub={breakdown.data ? `${fmtInt(week2.returned)} of ${fmtInt(week2.eligible)} eligible students` : undefined}
        />
        <KpiCard
          label="New signups"
          loading={!g}
          value={fmtInt(g?.signups.total ?? null)}
          current={g?.signups.total ?? null}
          previous={null}
          definition="Student accounts created in the range (test personas, staff, admin and hospital accounts excluded)."
          sub={g ? `${fmtInt(g.signups.google)} Google · ${fmtInt(g.signups.email)} email` : undefined}
        />
        <KpiCard
          label="Weekly active students"
          loading={!g}
          value={fmtInt(g?.wau.current ?? null)}
          current={g?.wau.current ?? null}
          previous={g?.wau.previous ?? null}
          previousLabel="prev. 7d"
          definition="Distinct students with at least one tracked, non-bot event in the last 7 days. Compared with the 7 days before. Independent of the date range above."
        />
        <KpiCard
          label="Finished onboarding"
          loading={!g}
          value={fmtPct(g ? safeRatio(g.funnel.onboarded, g.funnel.signed_up) : null, 0)}
          current={null}
          previous={null}
          definition="Share of students who signed up in the range and have completed onboarding. The onboarding flow is recent, so older signups never saw it."
          sub={g ? `${fmtInt(g.funnel.onboarded)} of ${fmtInt(g.funnel.signed_up)}` : undefined}
        />
        <KpiCard
          label="Answered 'how did you hear'"
          loading={!g}
          value={fmtInt(g?.heard_about.answered ?? null)}
          current={null}
          previous={null}
          definition="Students who answered the optional signup question. The question is recent, so compare against students who joined since it launched, not all students."
          sub={g ? `${fmtInt(g.heard_about.students_since_launch)} students joined since it launched` : undefined}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ReportCard
          title="Funnel by sign-up method"
          info="The same steps as the activation funnel, one row per sign-in method. Google is the account's sign-in provider. Shares are of the students who signed up in the range; 'Back 7d+' and 'Week 2' only count students old enough (hover for the denominator). Read small rows as a hint, not a result."
          description="Google vs email, students signed up in this range"
          bodyClassName="px-4 pb-4 pt-4"
        >
          <ReportState query={breakdown} skeleton={<BodySkeleton rows={3} />}>
            {(d) => <BreakdownTable rows={breakdownRows(d.segments, "method")} firstHeader="Method" />}
          </ReportState>
        </ReportCard>

        <ReportCard
          title="Funnel by entry page"
          info="Where the student first landed on the site, before signing up (first touch, recorded once per browser). Only accounts created after first-touch capture shipped have one; everyone else is 'Not recorded'. Listing page = /opportunities/<place>; State or city hub = /clinical-volunteering/...; Guide = /guides/...."
          description="First page the student saw"
          bodyClassName="px-4 pb-4 pt-4"
        >
          <ReportState query={breakdown} skeleton={<BodySkeleton rows={4} />}>
            {(d) => <BreakdownTable rows={breakdownRows(d.segments, "entry")} firstHeader="Entry page" />}
          </ReportState>
        </ReportCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ReportCard
          title="Signups per day"
          info="Student accounts created per Central-time day, split by how they signed in. Google means the account's sign-in provider is Google; everything else is email and password."
          description="Google vs email"
        >
          <ReportState query={growth} skeleton={<Skeleton className="h-[220px] w-full" />} isEmpty={(d) => d.signups.daily.length === 0}>
            {() => <TrendChart ariaLabel="Signups per day, Google and email" granularity="day" gaps={gaps} series={series} />}
          </ReportState>
        </ReportCard>

        <ReportCard
          title="Signups per week"
          info="Same accounts grouped into Central-time weeks that start on Monday. The first and last weeks can be partial."
          description="Newest week last"
          bodyClassName="px-4 pb-4 pt-4"
        >
          <ReportState query={growth} skeleton={<BodySkeleton rows={5} />}>
            {() => (
              <BarList
                rows={weeks}
                rowKey={(r) => r.start}
                label={(r) => `Week of ${fmtDate(r.start)}`}
                labelHeader="Week"
                columns={bucketCols}
                empty={<EmptyNote>No signups in this range.</EmptyNote>}
              />
            )}
          </ReportState>
        </ReportCard>
      </div>

      <ReportCard
        title="Activation funnel"
        info="Everyone who signed up in the range, and how many have done each thing since (at any time). Steps are separate checks on the same people, not a strict sequence. 'Came back' counts anyone with a sign-in or activity 7 or more days after signing up, and only includes students who signed up at least 7 days ago. Google signups finish onboarding differently from email signups, so read the onboarding step with the date of the onboarding launch in mind."
        description="Of students who signed up in this range"
      >
        <ReportState query={growth} skeleton={<BodySkeleton rows={6} />}>
          {(d) => (
            <FunnelBars
              caption="Activation funnel"
              steps={activationSteps(d.funnel).map((s) => ({ key: s.key, label: s.label, count: s.count }))}
            />
          )}
        </ReportState>
        {g && g.funnel.returned_eligible < g.funnel.signed_up && (
          <p className="mt-3 text-xs text-muted-foreground">
            "Came back" is out of {fmtInt(g.funnel.returned_eligible)} students who signed up 7 or more days ago (
            {fmtPct(safeRatio(g.funnel.returned, g.funnel.returned_eligible), 0)} returned).
          </p>
        )}
      </ReportCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <ReportCard
          title="What students use"
          info="Rows created in the selected range by real students, and how many different students did it. Imports, AI prompt copies and tour counts come from tracked events and only exist since the v2 tracking call sites shipped."
          description="Entries and distinct students in range"
          bodyClassName="px-0 pb-2"
        >
          <ReportState query={usage} skeleton={<div className="px-5 pb-3"><BodySkeleton rows={6} /></div>}>
            {(d) => (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-muted-foreground">
                    <th scope="col" className="px-5 pb-1 text-left font-medium">Feature</th>
                    <th scope="col" className="px-2 pb-1 text-right font-medium">Uses</th>
                    <th scope="col" className="px-5 pb-1 text-right font-medium">Students</th>
                  </tr>
                </thead>
                <tbody>
                  {FEATURES.map((f) => {
                    const v = d.features[f.key];
                    return (
                      <tr key={f.key} className="border-t border-border/60" title={f.note}>
                        <th scope="row" className="px-5 py-2 text-left font-normal text-foreground">{f.label}</th>
                        <td className="px-2 py-2 text-right tabular-nums">{fmtInt(v?.rows ?? 0)}</td>
                        <td className="px-5 py-2 text-right tabular-nums text-muted-foreground">{fmtInt(v?.users ?? 0)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </ReportState>
        </ReportCard>

        <AccountWallCard />

        <ReportCard
          title="Feature actions"
          info="Every product action students trigger, grouped by feature and action, from tracked tool_used events in the range (students only, bots and staff excluded). New features appear here as soon as they send an event; nothing to configure."
          description="Uses and distinct students per action"
          bodyClassName="px-0 pb-2"
        >
          <ReportState query={usage} skeleton={<div className="px-5 pb-3"><BodySkeleton rows={6} /></div>} isEmpty={(d) => d.actions.length === 0}>
            {(d) => (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-muted-foreground">
                    <th scope="col" className="px-5 pb-1 text-left font-medium">Feature / action</th>
                    <th scope="col" className="px-2 pb-1 text-right font-medium">Uses</th>
                    <th scope="col" className="px-5 pb-1 text-right font-medium">Students</th>
                  </tr>
                </thead>
                <tbody>
                  {groupFeatureActions(d.actions).map((g) => (
                    <FeatureGroupRows key={g.feature} feature={g.feature} uses={g.uses} actions={g.actions} />
                  ))}
                </tbody>
              </table>
            )}
          </ReportState>
        </ReportCard>

        <ReportCard
          title="Profile fill rates"
          info="Share of all real student accounts that have each field filled in right now (not limited to the date range). Low rates for older fields are expected: most accounts are Google sign-ins that never opened the profile."
          description="Share of all students with the field filled"
          bodyClassName="px-4 pb-4 pt-4"
        >
          <ReportState query={growth} skeleton={<BodySkeleton rows={7} />}>
            {(d) => (
              <BarList
                rows={fillRows(d.profile_fill)}
                rowKey={(r) => r.key}
                label={(r) => r.label}
                labelHeader="Field"
                columns={fillCols}
              />
            )}
          </ReportState>
        </ReportCard>

        <ReportCard
          title="Most saved places"
          info="Opportunities saved by the most students in the range. From saved_opportunities, not events."
          bodyClassName="px-4 pb-4 pt-4"
        >
          <ReportState query={{ ...usage, data: usage.data?.top_saved }} skeleton={<BodySkeleton rows={6} />}>
            {(rows) => (
              <BarList
                rows={rows}
                rowKey={(r) => r.opp_id}
                label={listingName}
                labelHeader="Place"
                columns={listingCols("Saves", "Students")}
                empty={<EmptyNote>No saves in this range.</EmptyNote>}
              />
            )}
          </ReportState>
        </ReportCard>

        <ReportCard
          title="Most apply clicks"
          info="Opportunities with the most clicks out to their own website or application link (outbound_apply_click events, bots and staff excluded)."
          bodyClassName="px-4 pb-4 pt-4"
        >
          <ReportState query={{ ...usage, data: usage.data?.top_outbound }} skeleton={<BodySkeleton rows={6} />}>
            {(rows) => (
              <BarList
                rows={rows}
                rowKey={(r) => r.opp_id}
                label={listingName}
                labelHeader="Place"
                columns={listingCols("Clicks", "Visitors")}
                empty={<EmptyNote>No apply clicks in this range.</EmptyNote>}
              />
            )}
          </ReportState>
        </ReportCard>

        <ReportCard
          title="How students heard about us"
          info="Free-text answers to the optional signup question, lowercased and grouped by identical text. The full list is on the Ops tools page."
          description={g ? `${fmtInt(g.heard_about.answered)} answers so far` : undefined}
          bodyClassName="px-4 pb-4 pt-4"
        >
          <ReportState query={growth} skeleton={<BodySkeleton rows={4} />}>
            {(d) => (
              <BarList
                rows={d.heard_about.top}
                rowKey={(r) => r.answer}
                label={(r) => r.answer}
                labelHeader="Answer"
                columns={[{ key: "count", label: "Students", value: (r) => r.count }]}
                empty={<EmptyNote>No answers yet.</EmptyNote>}
              />
            )}
          </ReportState>
        </ReportCard>

        <ReportCard
          title="Premium interest"
          info="Students who opened a premium gate or the premium page, and who started checkout, in the range, next to current premium accounts. 'Paid' counts accounts whose premium came from a payment; the rest are promo codes or accounts added by hand."
        >
          <ReportState query={growth} skeleton={<BodySkeleton rows={5} />}>
            {(d) => (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                {[
                  ["Saw a premium gate or page", d.premium.viewed_users, "signed-in students"],
                  ["Visited the premium page", d.premium.page_visitors, "browsers, incl. signed out"],
                  ["Started checkout", d.premium.checkout_users, "students"],
                  ["Premium accounts", d.premium.premium_accounts, "all sources, staff excluded"],
                  ["Paid accounts", d.premium.paid_accounts, "premium via payment"],
                  ["Active subscriptions", d.premium.active_subscriptions, "Stripe subscriptions"],
                ].map(([label, value, sub]) => (
                  <div key={String(label)}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="text-xl font-semibold tabular-nums text-foreground">{fmtInt(value as number)}</dd>
                    <dd className="text-xs text-muted-foreground">{sub}</dd>
                  </div>
                ))}
              </dl>
            )}
          </ReportState>
        </ReportCard>
      </div>

      <ReportCard
        title="Listing data health"
        info="Every opportunity in the directory by the result of the link checker, and how long ago each was last checked. 'Not checked yet' listings have never been verified."
        description={listings.data ? `${fmtInt(listings.data.total)} listings · last check ${fmtRelative(listings.data.newest_verified_at)}` : undefined}
      >
        <ReportState query={listings} skeleton={<BodySkeleton rows={6} />}>
          {(d) => (
            <div className="grid gap-6 lg:grid-cols-2">
              <BarList
                rows={d.by_status}
                rowKey={(r) => r.status}
                label={(r) => listingStatusLabel(r.status)}
                labelHeader="Link status"
                columns={[
                  { key: "count", label: "Listings", value: (r) => r.count },
                  { key: "pct", label: "Share", value: (r) => safeRatio(r.count, d.total), format: (n) => fmtPct(n, 0), hideOnMobile: true },
                ]}
              />
              <BarList
                rows={[
                  { k: "lt_7d", label: "Checked in the last 7 days", n: d.verified_age.lt_7d },
                  { k: "d7_30", label: "7 to 30 days ago", n: d.verified_age.d7_30 },
                  { k: "d30_90", label: "30 to 90 days ago", n: d.verified_age.d30_90 },
                  { k: "gt_90d", label: "More than 90 days ago", n: d.verified_age.gt_90d },
                  { k: "never", label: "Never checked", n: d.verified_age.never },
                ]}
                rowKey={(r) => r.k}
                label={(r) => r.label}
                labelHeader="Last checked"
                columns={[{ key: "n", label: "Listings", value: (r) => r.n }]}
              />
              <p className="text-xs text-muted-foreground lg:col-span-2">
                {fmtInt(d.imported_last_7d)} listings were imported or refreshed in the last 7 days.
                {d.last_import_job ? ` Last import job: ${d.last_import_job.job_type ?? "unknown"} (${d.last_import_job.status ?? "unknown"}).` : ""}
              </p>
            </div>
          )}
        </ReportState>
      </ReportCard>
    </div>
  );
}
