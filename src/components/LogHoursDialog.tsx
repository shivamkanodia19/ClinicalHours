import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HOUR_TYPES } from "@/components/dashboard/hourTypes";
import { cn } from "@/lib/utils";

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
}

interface LogHoursDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Present when editing an entry. */
  initial?: Partial<HourLogValues> | null;
  trackedOpportunities?: Array<{ id: string; name: string }>;
  canReflect?: boolean;
  /** Department is only stored for local (browser) logs. */
  showDepartment?: boolean;
  onSubmit: (values: HourLogValues, addReflection: boolean) => Promise<boolean> | boolean;
}

const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time
const CUSTOM = "__custom__";

export function LogHoursDialog({
  open,
  onOpenChange,
  initial,
  trackedOpportunities = [],
  canReflect,
  showDepartment,
  onSubmit,
}: LogHoursDialogProps) {
  const uid = useId();
  const editing = !!initial;
  const [type, setType] = useState("clinical_volunteering");
  const [oppId, setOppId] = useState<string>(CUSTOM);
  const [org, setOrg] = useState("");
  const [date, setDate] = useState(today());
  const [hours, setHours] = useState("2");
  const [supervisor, setSupervisor] = useState("");
  const [department, setDepartment] = useState("");
  const [notes, setNotes] = useState("");
  const [addReflection, setAddReflection] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  // Reset the form each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setType(initial?.activity_type || "clinical_volunteering");
    setOppId(initial?.opportunity_id || (initial ? CUSTOM : trackedOpportunities[0]?.id ?? CUSTOM));
    setOrg(initial?.organization ?? "");
    setDate(initial?.session_date || today());
    setHours(initial?.hours != null ? String(initial.hours) : "2");
    setSupervisor(initial?.supervisor_name ?? "");
    setDepartment(initial?.department ?? "");
    setNotes(initial?.notes ?? "");
    setAddReflection(false);
    setTouched(false);
    setSaving(false);
    // trackedOpportunities intentionally read only on open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial]);

  const hoursNum = parseFloat(hours);
  const custom = oppId === CUSTOM;
  const errors = {
    org: custom && !org.trim() ? "Add the organization name." : "",
    hours:
      !Number.isFinite(hoursNum) || hoursNum <= 0
        ? "Enter hours greater than 0."
        : hoursNum > 24
          ? "A single session can't be more than 24 hours."
          : "",
    date: !date ? "Pick a date." : date > today() ? "Sessions can't be in the future." : "",
  };
  const valid = !errors.org && !errors.hours && !errors.date;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!valid || saving) return;
    setSaving(true);
    const trackedName = trackedOpportunities.find((t) => t.id === oppId)?.name ?? "";
    const ok = await onSubmit(
      {
        activity_type: type,
        organization: custom ? org.trim() : trackedName,
        opportunity_id: custom ? "" : oppId,
        session_date: date,
        hours: Math.round(hoursNum * 100) / 100,
        supervisor_name: supervisor.trim(),
        department: department.trim(),
        notes: notes.trim(),
      },
      addReflection,
    );
    setSaving(false);
    if (ok) onOpenChange(false);
  };

  const fieldError = (msg: string, id: string) =>
    touched && msg ? (
      <p id={id} className="mt-1.5 text-xs text-destructive" role="alert">
        {msg}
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
            {trackedOpportunities.length > 0 ? (
              <div>
                <Label htmlFor={`${uid}-opp`}>Where</Label>
                <Select value={oppId} onValueChange={setOppId}>
                  <SelectTrigger id={`${uid}-opp`} className="mt-1.5">
                    <SelectValue placeholder="Choose a saved opportunity" />
                  </SelectTrigger>
                  <SelectContent>
                    {trackedOpportunities.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                    <SelectItem value={CUSTOM}>Somewhere else…</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            {custom && (
              <div className={cn(trackedOpportunities.length > 0 && "sm:col-span-2")}>
                <Label htmlFor={`${uid}-org`}>Organization</Label>
                <Input
                  id={`${uid}-org`}
                  className="mt-1.5"
                  placeholder="e.g. Houston Methodist"
                  value={org}
                  maxLength={150}
                  onChange={(e) => setOrg(e.target.value)}
                  aria-invalid={touched && !!errors.org}
                  aria-describedby={errors.org ? `${uid}-org-err` : undefined}
                />
                {fieldError(errors.org, `${uid}-org-err`)}
              </div>
            )}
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
                onChange={(e) => setDate(e.target.value)}
                aria-invalid={touched && !!errors.date}
                aria-describedby={errors.date ? `${uid}-date-err` : undefined}
              />
              {fieldError(errors.date, `${uid}-date-err`)}
            </div>
            <div>
              <Label htmlFor={`${uid}-hours`}>Hours</Label>
              <Input
                id={`${uid}-hours`}
                type="number"
                inputMode="decimal"
                step="0.25"
                min="0"
                max="24"
                className="mt-1.5 tabular-nums"
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                aria-invalid={touched && !!errors.hours}
                aria-describedby={errors.hours ? `${uid}-hours-err` : undefined}
              />
              {fieldError(errors.hours, `${uid}-hours-err`)}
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

          {!editing &&
            (canReflect ? (
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface-raised/50 p-3">
                <Switch checked={addReflection} onCheckedChange={setAddReflection} />
                <span>
                  <span className="block text-sm font-medium text-foreground">Add a guided reflection next</span>
                  <span className="block text-xs text-muted-foreground">Three quick prompts while it's fresh.</span>
                </span>
              </label>
            ) : (
              <p className="rounded-xl border border-premium/20 bg-premium/[0.06] px-3 py-2.5 text-xs text-muted-foreground">
                Guided reflections for AMCAS Most Meaningful essays are part of{" "}
                <Link to="/premium" className="font-medium text-premium hover:underline">
                  Premium
                </Link>
                .
              </p>
            ))}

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
