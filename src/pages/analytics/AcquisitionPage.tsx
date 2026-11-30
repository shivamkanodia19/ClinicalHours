import { Bot, Monitor, Smartphone, Tablet } from "lucide-react";
import { AnalyticsHeader } from "@/components/analytics/AnalyticsHeader";
import { BarList, type BarListColumn } from "@/components/analytics/BarList";
import { FunnelBars } from "@/components/analytics/FunnelBars";
import { ReportCard, ReportState, EmptyNote } from "@/components/analytics/ReportCard";
import { Skeleton } from "@/components/ui/skeleton";
import type { AcquisitionRow } from "@/lib/analytics/api";
import { ACQUISITION_NOTES, AI_LABELS, CHANNEL_LABELS, FUNNEL_NOTES } from "@/lib/analytics/definitions";
import { fmtInt, fmtPct, safeRatio } from "@/lib/analytics/format";
import { useAcquisition, useFunnel } from "@/lib/analytics/hooks";
import { useAnalyticsRange } from "@/lib/analytics/range";

const COLS: BarListColumn<AcquisitionRow>[] = [
  { key: "sessions", label: "Sessions", value: (r) => r.sessions },
  { key: "visitors", label: "Visitors", value: (r) => r.visitors, hideOnMobile: true },
  { key: "signups", label: "Signups", value: (r) => r.signups },
];

const DEVICE_ICON: Record<string, typeof Monitor> = { desktop: Monitor, mobile: Smartphone, tablet: Tablet };

function Totals({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-border bg-card p-4 shadow-elev-sm">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

const listSkeleton = (
  <div className="space-y-2" aria-hidden="true">
    {Array.from({ length: 6 }).map((_, i) => (
      <Skeleton key={i} className="h-8" style={{ width: `${95 - i * 10}%` }} />
    ))}
  </div>
);

export default function AcquisitionPage() {
  const { range } = useAnalyticsRange();
  const acq = useAcquisition(range);
  const funnel = useFunnel(range);
  const t = acq.data?.totals;
  const dims = acq.data?.dims;

  const dimCard = (
    title: string,
    rows: AcquisitionRow[] | undefined,
    labelHeader: string,
    labelFn: (r: AcquisitionRow) => React.ReactNode = (r) => r.key,
    info?: string,
  ) => (
    <ReportCard title={title} info={info}>
      <ReportState query={{ ...acq, data: rows }} skeleton={listSkeleton}>
        {(data) => (
          <BarList
            caption={`${title} by sessions`}
            rows={data}
            rowKey={(r) => r.key}
            label={labelFn}
            labelHeader={labelHeader}
            columns={COLS}
            limit={10}
          />
        )}
      </ReportState>
    </ReportCard>
  );

  const aiTotal = (dims?.ai_assistant ?? []).reduce((n, r) => n + r.sessions, 0);
  const aiSignups = (dims?.ai_assistant ?? []).reduce((n, r) => n + r.signups, 0);

  return (
    <div className="space-y-6">
      <AnalyticsHeader
        title="Acquisition"
        description="Where student sessions come from (first touch of each session) and how visitors convert."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {t ? (
          <>
            <Totals label="Sessions" value={fmtInt(t.sessions)} />
            <Totals label="Visitors" value={fmtInt(t.visitors)} />
            <Totals label="Signups" value={fmtInt(t.signups)} sub={`${fmtInt(t.signups_stitched)} linked to pre-signup browsing`} />
            <Totals
              label="Unattributed signups"
              value={fmtInt(t.signups_unattributed)}
              sub={`${fmtPct(safeRatio(t.signups_unattributed, t.signups), 0)} of signups have no first touch`}
            />
          </>
        ) : acq.isError ? null : (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[92px] rounded-2xl" />)
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          {dimCard("Channels", dims?.channel, "Channel", (r) => CHANNEL_LABELS[r.key] ?? r.key, `${ACQUISITION_NOTES.channel} ${ACQUISITION_NOTES.signups}`)}
        </div>
        <ReportCard
          className="lg:col-span-2"
          tone="accent"
          title="AI assistants"
          info={ACQUISITION_NOTES.ai_assistant}
          description={
            dims
              ? `${fmtInt(aiTotal)} sessions · ${fmtInt(aiSignups)} signups · ${fmtPct(safeRatio(aiTotal, t?.sessions ?? 0), 1)} of all sessions`
              : undefined
          }
          actions={<Bot className="h-4 w-4 text-brand-soft" aria-hidden="true" />}
        >
          <ReportState query={{ ...acq, data: dims?.ai_assistant }} skeleton={listSkeleton}>
            {(rows) => (
              <BarList
                caption="AI assistant sessions"
                rows={rows}
                rowKey={(r) => r.key}
                label={(r) => AI_LABELS[r.key] ?? r.key}
                labelHeader="Assistant"
                columns={COLS}
                highlight={() => true}
                empty={
                  <EmptyNote>
                    No sessions from ChatGPT, Perplexity, Copilot, Gemini or Claude in this range.
                  </EmptyNote>
                }
              />
            )}
          </ReportState>
        </ReportCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {dimCard("Referrers", dims?.referrer, "Host")}
        {dimCard("Landing pages", dims?.landing_path, "Path", (r) => <span className="font-mono text-xs">{r.key}</span>)}
        {dimCard("UTM sources", dims?.utm_source, "utm_source")}
        {dimCard("UTM campaigns", dims?.utm_campaign, "utm_campaign")}
        {dimCard("Devices", dims?.device, "Device", (r) => {
          const Icon = DEVICE_ICON[r.key];
          return (
            <span className="inline-flex items-center gap-2 capitalize">
              {Icon && <Icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />}
              {r.key}
            </span>
          );
        })}
        {dimCard("Countries", dims?.country, "Country", (r) => r.key, "Country comes from the edge request headers and is only recorded for v2 events; older sessions show (unknown).")}
      </div>

      <section aria-labelledby="funnel-heading" className="space-y-4 pt-2">
        <div>
          <h2 id="funnel-heading" className="font-display text-xl font-semibold tracking-tight">
            Funnel
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">From first visit to account to applying, for the selected range.</p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <ReportCard title="Visitor funnel" info={FUNNEL_NOTES.visitor} description="Distinct browsers reaching each step">
            <ReportState query={{ ...funnel, data: funnel.data?.visitor_steps }}>
              {(steps) => <FunnelBars steps={steps} caption="Visitor funnel" />}
            </ReportState>
          </ReportCard>
          <ReportCard title="New student funnel" info={FUNNEL_NOTES.student} description="Accounts created in range, followed forward">
            <ReportState query={{ ...funnel, data: funnel.data?.student_steps }}>
              {(steps) => <FunnelBars steps={steps} caption="New student funnel" />}
            </ReportState>
          </ReportCard>
        </div>
        <ReportCard title="Guest mode" info={FUNNEL_NOTES.guest}>
          <ReportState query={{ ...funnel, data: funnel.data?.guest }}>
            {(g) => (
              <dl className="grid grid-cols-3 gap-4 text-sm">
                <div>
                  <dt className="text-muted-foreground">Entered guest mode</dt>
                  <dd className="mt-1 font-display text-xl font-semibold tabular-nums">{fmtInt(g.entered)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Later signed in</dt>
                  <dd className="mt-1 font-display text-xl font-semibold tabular-nums">{fmtInt(g.converted)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Conversion</dt>
                  <dd className="mt-1 font-display text-xl font-semibold tabular-nums">{fmtPct(safeRatio(g.converted, g.entered))}</dd>
                </div>
              </dl>
            )}
          </ReportState>
        </ReportCard>
      </section>
    </div>
  );
}
