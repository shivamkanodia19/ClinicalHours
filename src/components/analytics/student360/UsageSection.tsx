import { Check, Minus } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { ReportError } from "@/components/analytics/ReportCard";
import type { Usage360 } from "@/lib/analytics/student360";
import { FUNNEL_STEPS, summarizeFeatures } from "@/lib/analytics/student360Logic";
import { fmtDate, fmtInt, fmtRelative, humanize } from "@/lib/analytics/format";
import { Facts, Nothing, Section, SubHead } from "./Section";

function Sparkline({ points }: { points: { week: string; sessions: number }[] }) {
  const max = Math.max(1, ...points.map((p) => p.sessions));
  const w = 260;
  const h = 40;
  const step = points.length > 1 ? w / (points.length - 1) : w;
  const d = points.map((p, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)},${(h - 3 - (p.sessions / max) * (h - 8)).toFixed(1)}`).join(" ");
  const total = points.reduce((n, p) => n + p.sessions, 0);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-10 w-full max-w-xs text-brand-soft" role="img" aria-label={`Sessions per week over the last ${points.length} weeks, ${total} in total`}>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function Ranked({ title, rows }: { title: string; rows: { label: string; n: number; sub?: string }[] }) {
  return (
    <div className="min-w-0">
      <SubHead>{title}</SubHead>
      {rows.length === 0 ? (
        <Nothing>Nothing yet.</Nothing>
      ) : (
        <ul className="mt-1 divide-y divide-border">
          {rows.map((r) => (
            <li key={r.label} className="flex items-baseline justify-between gap-3 py-1 text-sm">
              <span className="min-w-0 truncate" title={r.label}>{r.label}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{r.sub ? `${r.sub} · ` : ""}{fmtInt(r.n)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function UsageSection({
  usage, loading, error, counts, onRetry, missing,
}: {
  usage: Usage360 | null | undefined;
  loading: boolean;
  error: unknown;
  counts: Record<string, number>;
  onRetry: () => void;
  missing: boolean;
}) {
  return (
    <Section title="How they use the app" count={usage ? `${fmtInt(usage.sessions)} sessions` : null} id="usage">
      {missing ? (
        <Nothing>Usage details need the student 360 migration (20261217000100).</Nothing>
      ) : loading ? (
        <Skeleton className="h-32 rounded-xl" aria-busy="true" />
      ) : error ? (
        <ReportError error={error} onRetry={onRetry} />
      ) : !usage ? (
        <Nothing>No usage recorded yet.</Nothing>
      ) : (
        <>
          <Facts
            items={[
              ["First seen", usage.first_seen_at ? fmtDate(usage.first_seen_at) : null],
              ["Last seen", usage.last_seen_at ? fmtRelative(usage.last_seen_at) : null],
              ["Days active", fmtInt(usage.active_days)],
              ["Page views", fmtInt(usage.page_views)],
              ["Searches", `${fmtInt(usage.searches)}${usage.zero_result_searches ? ` (${usage.zero_result_searches} found nothing)` : ""}`],
              ["Listings opened", fmtInt(usage.listing_views)],
              ["Apply taps", fmtInt(usage.apply_clicks)],
              ["Events", fmtInt(usage.events)],
            ]}
          />
          <div>
            <SubHead>Sessions per week (last 26 weeks)</SubHead>
            <Sparkline points={usage.weekly} />
          </div>
          <div>
            <SubHead>Funnel</SubHead>
            <ul className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
              {FUNNEL_STEPS.map((s) => {
                const done = Boolean(usage.funnel?.[s.key]);
                return (
                  <li key={s.key} className="flex items-center gap-1.5 text-sm">
                    {done ? <Check className="h-4 w-4 text-success" aria-label="Yes" /> : <Minus className="h-4 w-4 text-muted-foreground" aria-label="No" />}
                    <span className={done ? "" : "text-muted-foreground"}>{s.label}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Ranked title="Top pages" rows={usage.top_pages.map((p) => ({ label: p.path, n: p.views }))} />
            <Ranked
              title="Top searches"
              rows={usage.top_searches.map((s) => ({ label: s.query, n: s.searches, sub: s.last_results !== null ? `${s.last_results} results` : undefined }))}
            />
            <Ranked
              title="Devices"
              rows={usage.devices.map((d) => ({ label: [humanize(d.device_type), d.browser, d.os].filter((x) => x !== "unknown").join(" · ") || "Unknown", n: d.sessions }))}
            />
          </div>
          <div>
            <SubHead>Features used</SubHead>
            <div className="mt-1 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground"><th className="py-1 pr-3 font-normal">Feature</th><th className="py-1 pr-3 text-right font-normal">Uses</th><th className="py-1 font-normal">Last used</th></tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {summarizeFeatures(usage.features, counts).map((f) => (
                    <tr key={f.label}>
                      <td className="py-1 pr-3">{f.label}</td>
                      <td className="py-1 pr-3 text-right tabular-nums">{f.uses ? fmtInt(f.uses) : <span className="text-muted-foreground">0</span>}</td>
                      <td className="py-1 text-muted-foreground">{f.lastAt ? fmtRelative(f.lastAt) : "never tracked"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {usage.features.length > 0 && (
              <details className="mt-2 text-xs text-muted-foreground">
                <summary className="cursor-pointer">Every tracked action ({usage.features.length})</summary>
                <ul className="mt-1 grid gap-x-4 sm:grid-cols-2">
                  {usage.features.map((f) => (
                    <li key={`${f.feature}:${f.action}`} className="flex justify-between gap-2 py-0.5">
                      <span>{humanize(f.feature)} · {humanize(f.action).toLowerCase()}</span>
                      <span className="tabular-nums">{f.uses}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </>
      )}
    </Section>
  );
}
