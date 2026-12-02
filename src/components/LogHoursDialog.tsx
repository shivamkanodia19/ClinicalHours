import { useEffect, useId, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HOUR_TYPES } from "@/components/dashboard/hourTypes";
import { cn } from "@/lib/utils";
import { CARE_LEVELS, normalizeCareLevel, type CareLevel } from "@/lib/path";
import { matchSavedPlace, normalizeOrgName } from "@/lib/hoursMatching";
import { MAX_SESSION_HOURS, validateSessionDate, validateSessionHours } from "@/lib/hourLogValidation";

export interface HourLogValues {
  activity_type: string;
  organization: string;
  /** opportunities.id of a saved opportunity, or "" for a custom organization. */
  opportunity_id: string;
  session_date: string;
  hours: number;
  supervisor_name: string;
  department: string;
  notes: string;
  /** Pre-PA only: patient care vs healthcare experience. "" = untagged. */
  care_level: CareLevel | "";
}

interface LogHoursDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Present when editing an entry. */
  initial?: Partial<HourLogValues> | null;
  /** Starting values for a NEW session (e.g. "Log hours here", "Duplicate last shift"). Ignored when `initial` is set. */
  prefill?: Partial<HourLogValues> | null;
  /** One line shown under the form for a new session started from a prefill ("Copied from your last shift..."). */
  prefillNote?: string | null;
  trackedOpportunities?: Array<{ id: string; name: string }>;
  canReflect?: boolean;
  /** Department is only stored for local (browser) logs. */
  showDepartment?: boolean;
  /** Pre-PA students tag each session PCE or HCE. */
  showCareLevel?: boolean;
  onSubmit: (values: HourLogValues, addReflection: boolean) => Promise<boolean> | boolean;
}

const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time

export function LogHoursDialog({
  open,
  onOpenChange,
  initial,
  prefill,
  prefillNote,
  trackedOpportunities = [],
  canReflect,
  showDepartment,
  showCareLevel,
  onSubmit,
}: LogHoursDialogProps) {
  const uid = useId();
  const editing = !!initial;
  const [type, setType] = useState("clinical_volunteering");
  const [org, setOrg] = useState("");
  /** An entry already linked to a place that is no longer saved keeps its link while the name is unchanged. */
  const linked = useRef<{ id: string; name: string } | null>(null);
  const [date, setDate] = useState(today());
  const [hours, setHours] = useState("");
  const [supervisor, setSupervisor] = useState("");
  const [department, setDepartment] = useState("");
  const [notes, setNotes] = useState("");
  const [careLevel, setCareLevel] = useState<CareLevel | "">("");
  const [addReflection, setAddReflection] = useState(false);
  const [touched, setTouched] = useState(false);
  /** Fields the user has left; their errors show before Save is pressed. */
  const [blurred, setBlurred] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  // Reset the form each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    const seed = initial ?? prefill ?? null;
    setType(seed?.activity_type || "clinical_volunteering");
    const seededName = seed?.opportunity_id ? trackedOpportunities.find((t) => t.id === seed.opportunity_id)?.name : undefined;
    const name = seed?.organization || seededName || "";
    setOrg(name);
    linked.current = seed?.opportunity_id && name ? { id: seed.opportunity_id, name } : null;
    setDate(initial?.session_date || today());
    // No default: a quick Save must not record an unintended 2-hour shift.
    setHours(seed?.hours != null ? String(seed.hours) : "");
    setSupervisor(initial?.supervisor_name ?? "");
    setDepartment(initial?.department ?? "");
    setNotes(initial?.notes ?? "");
    setCareLevel(normalizeCareLevel(seed?.care_level) ?? "");
    setAddReflection(false);
    setTouched(false);
    setBlurred({});
    setSaving(false);
    // trackedOpportunities intentionally read only on open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial, prefill]);

  const hoursNum = parseFloat(hours);
  const errors = {
    org: !org.trim() ? "Add the organization name." : "",
    hours: validateSessionHours(hours),
    date: validateSessionDate(date, today()),
  };
  const valid = !errors.org && !errors.hours && !errors.date;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!valid || saving) return;
    setSaving(true);
    // Link by id when the name is a saved place (picked or typed); anything else stays free text.
    const keptLink = linked.current && normalizeOrgName(linked.current.name) === normalizeOrgName(org) ? linked.current.id : "";
    const match = matchSavedPlace(org, trackedOpportunities);
    const ok = await onSubmit(
      {
        activity_type: type,
        organization: org.trim(),
        opportunity_id: match?.id ?? keptLink,
        session_date: date,
        hours: Math.round(hoursNum * 100) / 100,
        supervisor_name: supervisor.trim(),
        department: department.trim(),
        notes: notes.trim(),
        care_level: showCareLevel ? careLevel : "",
      },
      addReflection,
    );
    setSaving(false);
    if (ok) onOpenChange(false);
  };

  const blur = (field: string) => setBlurred((b) => (b[field] ? b : { ...b, [field]: true }));
  const show = (field: "org" | "hours" | "date") => (touched || !!blurred[field]) && !!errors[field];

  const fieldError = (field: "org" | "hours" | "date", id: string) =>
    show(field) ? (
      <p id={id} className="mt-1.5 text-xs text-destructive" role="alert">
        {errors[field]}
      </p>
    ) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit session" : "Log hours"}</DialogTitle>
          <DialogDescription>
            {editing ? "Update this session's details." : "Record a shift, shadowing day or volunteer session."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} noValidate className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor={`${uid}-type`}>Activity</Label>
              <Select value={type} onValueChange={setType}>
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
            <details className="text-meta text-muted-foreground sm:col-span-2 [&_summary]:cursor-pointer [&_summary]:font-medium [&_summary]:text-foreground">
              <summary>What counts as clinical hours?</summary>
              <p className="mt-1">
                Patient-facing volunteering, scribing, EMT, CNA and medical assistant work count as clinical. Shadowing is tracked
                separately. Volunteering with no patient contact is non-clinical.
              </p>
            </details>
            {showCareLevel && (
              <div className="sm:col-span-2">
                <Label htmlFor={`${uid}-care`}>
                  Experience type <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <Select value={careLevel || "none"} onValueChange={(v) => setCareLevel(v === "none" ? "" : (v as CareLevel))}>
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
                <p className="mt-1.5 text-xs text-muted-foreground">PCE is hands-on care (EMT, CNA, MA). HCE is scribing, shadowing and similar.</p>
              </div>
            )}
            <div className="sm:col-span-2">
              <Label htmlFor={`${uid}-org`}>Organization</Label>
              <Input
                id={`${uid}-org`}
                className="mt-1.5 pr-9"
                placeholder={trackedOpportunities.length > 0 ? "Pick a saved place or type a name" : "e.g. Houston Methodist"}
                value={org}
                maxLength={150}
                list={trackedOpportunities.length > 0 ? `${uid}-places` : undefined}
                autoComplete="off"
                onChange={(e) => setOrg(e.target.value)}
                onBlur={() => blur("org")}
                aria-invalid={show("org")}
                aria-describedby={show("org") ? `${uid}-org-err` : undefined}
              />
              {trackedOpportunities.length > 0 && (
                <datalist id={`${uid}-places`}>
                  {trackedOpportunities.map((t) => (
                    <option key={t.id} value={t.name} />
                  ))}
                </datalist>
              )}
              {fieldError("org", `${uid}-org-err`)}
              {trackedOpportunities.length > 0 && !org.trim() && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="Your saved places">
                  <span className="text-meta text-muted-foreground">Saved places:</span>
                  {trackedOpportunities.slice(0, 4).map((t) => (
                    <Button key={t.id} type="button" variant="outline" size="sm" className="h-7 max-w-full truncate px-2.5 text-meta" onClick={() => setOrg(t.name)}>
                      {t.name}
                    </Button>
                  ))}
                </div>
              )}
              {matchSavedPlace(org, trackedOpportunities) && (
                <p className="mt-1.5 text-xs text-muted-foreground">Counts toward this place on your tracker.</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor={`${uid}-date`}>Date</Label>
              <Input
                id={`${uid}-date`}
                type="date"
                className="mt-1.5"
                value={date}
                max={today()}
                onClick={(e) => {
                  // The browser's own calendar icon sits inside the field; let a click anywhere on it open the picker too.
                  try {
                    e.currentTarget.showPicker?.();
                  } catch {
                    /* needs a user gesture or is unsupported: typing still works */
                  }
                }}
                onChange={(e) => setDate(e.target.value)}
                onBlur={() => blur("date")}
                aria-invalid={show("date")}
                aria-describedby={show("date") ? `${uid}-date-err` : undefined}
              />
              {fieldError("date", `${uid}-date-err`)}
            </div>
            <div>
              <Label htmlFor={`${uid}-hours`}>Hours</Label>
              <Input
                id={`${uid}-hours`}
                type="number"
                inputMode="decimal"
                step="0.25"
                min="0"
                max={MAX_SESSION_HOURS}
                className="mt-1.5 tabular-nums"
                value={hours}
                placeholder="e.g. 4"
                onChange={(e) => setHours(e.target.value)}
                onBlur={() => blur("hours")}
                aria-invalid={show("hours")}
                aria-describedby={show("hours") ? `${uid}-hours-err` : `${uid}-hours-hint`}
              />
              {show("hours") ? (
                fieldError("hours", `${uid}-hours-err`)
              ) : (
                <p id={`${uid}-hours-hint`} className="mt-1.5 text-xs text-muted-foreground">
                  Max {MAX_SESSION_HOURS} hours per session
                </p>
              )}
            </div>
          </div>

          <div className={cn("grid gap-4", showDepartment && "sm:grid-cols-2")}>
            <div>
              <Label htmlFor={`${uid}-sup`}>
                Supervisor <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id={`${uid}-sup`}
                className="mt-1.5"
                placeholder="Dr. Jane Smith"
                value={supervisor}
                maxLength={120}
                onChange={(e) => setSupervisor(e.target.value)}
              />
            </div>
            {showDepartment && (
              <div>
                <Label htmlFor={`${uid}-dept`}>
                  Department <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <Input
                  id={`${uid}-dept`}
                  className="mt-1.5"
                  placeholder="e.g. Emergency"
                  value={department}
                  maxLength={120}
                  onChange={(e) => setDepartment(e.target.value)}
                />
              </div>
            )}
          </div>

          <div>
            <Label htmlFor={`${uid}-notes`}>
              Notes <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              id={`${uid}-notes`}
              className="mt-1.5"
              rows={3}
              placeholder="What did you do? Anything memorable?"
              value={notes}
              maxLength={4000}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {!editing && canReflect && (
            <label className="flex cursor-pointer items-center gap-3 rounded-md border border-border bg-surface-sunken p-3">
              <Switch checked={addReflection} onCheckedChange={setAddReflection} />
              <span>
                <span className="block text-sm font-medium text-foreground">Add a guided reflection next</span>
                <span className="block text-xs text-muted-foreground">Three quick prompts while it's fresh.</span>
              </span>
            </label>
          )}

          {touched && !valid && (
            <p className="text-sm text-destructive" role="alert">
              {[errors.org, errors.date, errors.hours].filter(Boolean)[0]}
            </p>
          )}

          {!editing && prefillNote && <p className="text-meta text-muted-foreground">{prefillNote}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save changes" : addReflection ? "Save and reflect" : "Save session"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default LogHoursDialog;
