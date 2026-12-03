import { useState } from "react";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { CalendarRange, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useAnalyticsRange } from "@/lib/analytics/range";
import { RANGE_PRESETS, toIsoDay, parseIsoDay } from "@/lib/analytics/timeRanges";
import { analyticsKeys } from "@/lib/analytics/hooks";

/** Segmented 7D / 30D / 90D presets plus a custom Central-time date range. */
export function RangePicker({ showPresets = true }: { showPresets?: boolean }) {
  const { state, range, setRange, refresh } = useAnalyticsRange();
  const queryClient = useQueryClient();
  const refreshing = useIsFetching({ queryKey: analyticsKeys.all }) > 0;
  const [open, setOpen] = useState(false);
  const today = toIsoDay(new Date());
  const [from, setFrom] = useState(state.from ?? toIsoDay(range.since));
  const [to, setTo] = useState(state.to ?? today);

  const fromD = parseIsoDay(from);
  const toD = parseIsoDay(to);
  const valid = Boolean(fromD && toD && toD >= fromD && to <= today);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {showPresets && (
      <div
        role="radiogroup"
        aria-label="Date range"
        className="inline-flex items-center rounded-[0.625rem] border border-border bg-surface p-0.5"
      >
        {RANGE_PRESETS.map((p) => {
          const active = state.preset === p.value;
          return (
            <button
              key={p.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setRange({ preset: p.value })}
              className={cn(
                "h-8 rounded-[0.5rem] px-3 text-xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active ? "bg-surface-overlay text-foreground shadow-elev-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p.label}
            </button>
          );
        })}
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              role="radio"
              aria-checked={state.preset === "custom"}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-[0.5rem] px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                state.preset === "custom"
                  ? "bg-surface-overlay text-foreground shadow-elev-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
              {state.preset === "custom" ? range.label : "Custom"}
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 space-y-4">
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">Custom range</p>
              <p className="text-xs text-muted-foreground">Inclusive Central-time days. Compared with the same days shifted back by the length of the range.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="range-from" className="text-xs">
                  From
                </Label>
                <Input id="range-from" type="date" value={from} max={to || today} onChange={(e) => setFrom(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="range-to" className="text-xs">
                  To
                </Label>
                <Input id="range-to" type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={!valid}
                onClick={() => {
                  setRange({ preset: "custom", from, to });
                  setOpen(false);
                }}
              >
                Apply
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      </div>
      )}
      <Button
        variant="outline"
        size="icon"
        className="h-9 w-9"
        aria-label="Refresh data"
        onClick={() => {
          refresh();
          queryClient.invalidateQueries({ queryKey: analyticsKeys.all });
        }}
      >
        <RefreshCw className={cn("h-4 w-4", refreshing && "motion-safe:animate-spin")} aria-hidden="true" />
      </Button>
    </div>
  );
}

export default RangePicker;
