import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from "recharts";
import type { Granularity, TimeseriesPoint } from "@/lib/analytics/api";
import { fmtCompact, fmtNumber } from "@/lib/analytics/format";
import { parseIsoDay } from "@/lib/analytics/timeRanges";
import { AXIS, SERIES } from "./chartTheme";

export interface TrendSeries {
  key: string;
  label: string;
  data: TimeseriesPoint[];
  color?: 1 | 2;
}

interface TrendChartProps {
  series: TrendSeries[];
  granularity: Granularity;
  /** Inclusive UTC day ranges to shade (data gaps). */
  gaps?: { start: string; end: string }[];
  height?: number;
  format?: (n: number) => string;
  ariaLabel: string;
}

const DAY = 86_400_000;

function tickLabel(t: number, g: Granularity): string {
  const d = new Date(t);
  if (g === "month") return d.toLocaleDateString(undefined, { month: "short", year: "2-digit", timeZone: "UTC" });
  if (g === "hour") return d.toLocaleTimeString(undefined, { hour: "numeric", timeZone: "UTC" });
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

function bucketLabel(t: number, g: Granularity): string {
  const d = new Date(t);
  const opts: Intl.DateTimeFormatOptions = { timeZone: "UTC" };
  if (g === "month") return d.toLocaleDateString(undefined, { ...opts, month: "long", year: "numeric" });
  if (g === "week") return `Week of ${d.toLocaleDateString(undefined, { ...opts, month: "short", day: "numeric", year: "numeric" })}`;
  if (g === "hour") return d.toLocaleString(undefined, { ...opts, month: "short", day: "numeric", hour: "numeric" }) + " UTC";
  return d.toLocaleDateString(undefined, { ...opts, weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

/**
 * Time-series chart (one y-axis). One series renders as a soft area; two as
 * lines with a legend. Data gaps are shaded and labelled in the tooltip.
 */
export function TrendChart({ series, granularity, gaps = [], height = 220, format = fmtNumber, ariaLabel }: TrendChartProps) {
  const { rows, domain } = useMemo(() => {
    const map = new Map<number, Record<string, number>>();
    for (const s of series) {
      for (const p of s.data) {
        const t = new Date(p.bucket).getTime();
        if (Number.isNaN(t)) continue;
        const row = map.get(t) ?? { t };
        row[s.key] = p.value;
        map.set(t, row);
      }
    }
    const sorted = [...map.values()].sort((a, b) => a.t - b.t);
    const min = sorted[0]?.t ?? 0;
    const max = sorted[sorted.length - 1]?.t ?? 0;
    return { rows: sorted, domain: [min, max] as [number, number] };
  }, [series]);

  const gapAreas = useMemo(
    () =>
      gaps
        .map((g) => {
          const s = parseIsoDay(g.start);
          const e = parseIsoDay(g.end);
          if (!s || !e) return null;
          const x1 = Math.max(s.getTime(), domain[0]);
          const x2 = Math.min(e.getTime() + DAY, domain[1]);
          return x2 > x1 ? { x1, x2, start: s.getTime(), end: e.getTime() + DAY } : null;
        })
        .filter((g): g is { x1: number; x2: number; start: number; end: number } => g !== null),
    [gaps, domain],
  );

  const inGap = (t: number) => gapAreas.some((g) => t >= g.start && t < g.end);

  const TooltipBody = ({ active, payload, label }: TooltipProps<number, string>) => {
    if (!active || !payload?.length || typeof label !== "number") return null;
    return (
      <div className="min-w-[10rem] rounded-xl border border-border-strong bg-surface-overlay px-3 py-2 text-xs shadow-elev-lg">
        <p className="mb-1.5 font-medium text-foreground">{bucketLabel(label, granularity)}</p>
        {payload.map((p) => {
          const s = series.find((x) => x.key === p.dataKey);
          return (
            <div key={String(p.dataKey)} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span className="h-2 w-2 rounded-full" style={{ background: SERIES[s?.color ?? 1] }} aria-hidden="true" />
                {s?.label ?? p.name}
              </span>
              <span className="font-medium tabular-nums text-foreground">{format(Number(p.value ?? 0))}</span>
            </div>
          );
        })}
        {inGap(label) && <p className="mt-1.5 text-warning">Data gap: no events recorded</p>}
      </div>
    );
  };

  const common = (
    <>
      <CartesianGrid vertical={false} stroke={AXIS.grid} strokeDasharray="0" />
      {gapAreas.map((g, i) => (
        <ReferenceArea
          key={i}
          x1={g.x1}
          x2={g.x2}
          ifOverflow="hidden"
          fill="hsl(var(--warning))"
          fillOpacity={0.07}
          stroke="hsl(var(--warning))"
          strokeOpacity={0.25}
          strokeDasharray="3 3"
        />
      ))}
      <XAxis
        dataKey="t"
        type="number"
        scale="time"
        domain={domain}
        tickFormatter={(t: number) => tickLabel(t, granularity)}
        tick={AXIS.tick}
        tickLine={false}
        axisLine={{ stroke: AXIS.line }}
        minTickGap={28}
      />
      <YAxis
        tick={AXIS.tick}
        tickLine={false}
        axisLine={false}
        width={40}
        allowDecimals={false}
        tickFormatter={(n: number) => fmtCompact(n)}
      />
      <Tooltip
        content={<TooltipBody />}
        cursor={{ stroke: "hsl(var(--border-strong))", strokeWidth: 1 }}
        isAnimationActive={false}
      />
    </>
  );

  const single = series.length === 1;

  return (
    <div>
      {!single && (
        <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-muted-foreground" aria-hidden="true">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded-full" style={{ background: SERIES[s.color ?? 1] }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
      <div role="img" aria-label={ariaLabel} style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          {single ? (
            <AreaChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
              <defs>
                <linearGradient id={`fill-${series[0].key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={SERIES[series[0].color ?? 1]} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={SERIES[series[0].color ?? 1]} stopOpacity={0} />
                </linearGradient>
              </defs>
              {common}
              <Area
                type="monotone"
                dataKey={series[0].key}
                name={series[0].label}
                stroke={SERIES[series[0].color ?? 1]}
                strokeWidth={2}
                fill={`url(#fill-${series[0].key})`}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: "hsl(var(--card))" }}
                isAnimationActive={false}
              />
            </AreaChart>
          ) : (
            <LineChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
              {common}
              {series.map((s) => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.label}
                  stroke={SERIES[s.color ?? 1]}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 2, stroke: "hsl(var(--card))" }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default TrendChart;
