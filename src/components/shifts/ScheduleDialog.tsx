import { useEffect, useId, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HOUR_TYPES } from "@/components/dashboard/hourTypes";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { matchSavedPlace, placeSuggestions } from "@/lib/hoursMatching";
import { CARE_LEVELS, type CareLevel } from "@/lib/path";
import { WEEKDAY_NAMES, WEEKDAY_SHORT, localDate } from "@/lib/pendingShifts";
import { createSchedule, updateSchedule, validateScheduleInput, type ShiftSchedule } from "@/lib/shiftSchedules";
import { trackFeature } from "@/lib/tracking";
import { cn } from "@/lib/utils";

export interface SchedulePrefill {
  organization?: string;
  opportunity_id?: string | null;
  activity_type?: string;
  care_level?: CareLevel | null;
  weekday?: number;
  hours?: number;
  start_time?: string | null;
  starts_on?: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Present when editing. */
  schedule?: ShiftSchedule | null;
  prefill?: SchedulePrefill | null;
  /** Saved places (matched by id) and the student's own clinics (matched by name). */
  places: Array<{ id: string; name: string }>;
  ownPlaceNames: string[];
  /** Places from the hours log, offered when little or nothing is saved (most recent first). */
  recentPlaces?: Array<{ organization: string; date: string }>;
  /** Pre-PA: tag the shift PCE or HCE. */
  showCareLevel: boolean;
  /** Where the student started from, for usage tracking: "logged_shift" | "hours_page" | "tracker_accepted" | "dashboard". */
  source: string;
  onSaved: (schedule: ShiftSchedule | null, created: boolean) => void;
}

const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : "");

/** The recurring-shift form: place, weekday chips, hours, optional start time. One short block, nothing else required. */
export function ScheduleDialog({ open, onOpenChange, schedule, prefill, places, ownPlaceNames, recentPlaces = [], showCareLevel, source, onSaved }: Props) {
  const { user } = useAuth();
  const { toast } = useToast();
  const uid = useId();
  const [organization, setOrganization] = useState("");
  const [opportunityId, setOpportunityId] = useState<string | null>(null);
  const [weekday, setWeekday] = useState<number | null>(null);
  const [hours, setHours] = useState("");
  const [startTime, setStartTime] = useState("");
  const [activity, setActivity] = useState("clinical_volunteering");
  const [care, setCare] = useState<CareLevel | "">("");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const src = schedule ?? null;
    const p = prefill ?? {};
    const oppId = src ? src.opportunity_id : p.opportunity_id ?? null;
    setOpportunityId(oppId);
    setOrganization(src ? src.organization_name : (oppId && places.find((x) => x.id === oppId)?.name) || p.organization || "");
    setWeekday(src ? src.weekday : p.weekday ?? null);
    setHours(src ? String(src.hours) : p.hours ? String(p.hours) : "");
    setStartTime(hhmm(src ? src.start_time : p.start_time));
    setActivity(src ? src.activity_type : p.activity_type || "clinical_volunteering");
    setCare(src ? src.care_level ?? "" : p.care_level ?? "");
    setStartsOn(src ? src.starts_on : p.starts_on || localDate());
    setEndsOn(src?.ends_on ?? "");
    setError("");
    setSaving(false);
    // Re-seed only when the dialog opens or switches schedule, not on every list refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, schedule?.id]);

  const { names: suggestions, label: suggestionLabel } = useMemo(
    () => placeSuggestions(places.map((p) => p.name), ownPlaceNames, recentPlaces),
    [places, ownPlaceNames, recentPlaces],
  );

  const onPlaceChange = (v: string) => {
    setOrganization(v);
    setOpportunityId(matchSavedPlace(v, places)?.id ?? null);
  };

  const submit = async () => {
    if (!user || saving) return;
    const h = parseFloat(hours);
    const input = {
      opportunity_id: opportunityId,
      organization_name: organization.trim(),
      activity_type: activity,
      care_level: showCareLevel && care ? care : null,
      weekday: weekday ?? -1,
      start_time: startTime || null,
      hours: h,
      starts_on: startsOn,
      ends_on: endsOn || null,
    };
    const problem = validateScheduleInput(input);
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    setSaving(true);
    try {
      if (schedule) {
        const ok = await updateSchedule(user.id, schedule.id, input);
        if (!ok) {
          toast({ title: "Couldn't save changes", description: "Try again in a moment.", variant: "destructive" });
          return;
        }
        trackFeature("hours", "schedule_edited");
        onSaved(null, false);
      } else {
        const created = await createSchedule(user.id, input);
        if (!created) {
          toast({ title: "Couldn't set up that shift", description: "Try again in a moment.", variant: "destructive" });
          return;
        }
        trackFeature("hours", "schedule_created", { source, has_start_time: !!input.start_time, weekday: input.weekday });
        onSaved(created, true);
      }
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const wdLabel = uid + "-wd";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{schedule ? "Edit weekly shift" : "Set up a weekly shift"}</DialogTitle>
          <DialogDescription>Set it once. Each week it shows up for you to confirm with one tap.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div>
            <Label htmlFor={`${uid}-place`}>Place</Label>
            <Input
              id={`${uid}-place`}
              className="mt-1.5"
              list={suggestions.length > 0 ? `${uid}-places` : undefined}
              value={organization}
              maxLength={200}
              autoComplete="off"
              placeholder={suggestions.length > 0 ? "Pick a place or type a name" : "Where you volunteer or work"}
              onChange={(e) => onPlaceChange(e.target.value)}
            />
            {suggestions.length > 0 && (
              <datalist id={`${uid}-places`}>
                {suggestions.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            )}
            {suggestions.length > 0 && !organization.trim() && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label={suggestionLabel}>
                <span className="text-meta text-muted-foreground">{suggestionLabel}:</span>
                {suggestions.slice(0, 4).map((n) => (
                  <Button key={n} type="button" variant="outline" size="sm" className="h-7 max-w-full truncate px-2.5 text-meta" onClick={() => onPlaceChange(n)}>
                    {n}
                  </Button>
                ))}
              </div>
            )}
          </div>

          <div>
            <span id={wdLabel} className="text-ui font-medium text-foreground">
              Day
            </span>
            <div role="radiogroup" aria-labelledby={wdLabel} className="mt-1.5 flex flex-wrap gap-1.5">
              {WEEKDAY_SHORT.map((d, i) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={weekday === i}
                  aria-label={WEEKDAY_NAMES[i]}
                  onClick={() => setWeekday(i)}
                  className={cn(
                    "h-10 min-w-[3rem] rounded-md border px-3 text-ui font-medium transition-colors",
                    weekday === i ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface text-foreground hover:bg-accent",
                  )}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor={`${uid}-hours`}>Hours per shift</Label>
              <Input id={`${uid}-hours`} className="mt-1.5" type="number" inputMode="decimal" min="0.25" max="24" step="0.25" value={hours} onChange={(e) => setHours(e.target.value)} placeholder="4" />
            </div>
            <div>
              <Label htmlFor={`${uid}-start`}>
                Start time <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input id={`${uid}-start`} className="mt-1.5" type="time" value={startTime} aria-describedby={`${uid}-start-hint`} onChange={(e) => setStartTime(e.target.value)} />
              <p id={`${uid}-start-hint`} className="mt-1.5 text-meta text-muted-foreground">
                Optional. Used for the calendar reminder. Without it the event is set for 5:00 PM.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor={`${uid}-type`}>Kind of hours</Label>
              <Select value={activity} onValueChange={setActivity}>
                <SelectTrigger id={`${uid}-type`} className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {HOUR_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {showCareLevel && (
              <div>
                <Label htmlFor={`${uid}-care`}>Patient care or healthcare</Label>
                <Select value={care || "none"} onValueChange={(v) => setCare(v === "none" ? "" : (v as CareLevel))}>
                  <SelectTrigger id={`${uid}-care`} className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not tagged</SelectItem>
                    {CARE_LEVELS.map((c) => (
                      <SelectItem key={c.key} value={c.key}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <details className="rounded-md border border-border px-3 py-2 text-ui">
            <summary className="cursor-pointer text-muted-foreground">Dates</summary>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor={`${uid}-from`}>Starts</Label>
                <DateInput id={`${uid}-from`} className="mt-1.5" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
              </div>
              <div>
                <Label htmlFor={`${uid}-to`}>
                  Ends <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <DateInput id={`${uid}-to`} className="mt-1.5" value={endsOn} min={startsOn} onChange={(e) => setEndsOn(e.target.value)} />
              </div>
            </div>
          </details>

          {error && (
            <p role="alert" className="text-ui text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : schedule ? "Save changes" : "Set it up"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
