import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isOverdue, type TrackerRow } from "@/lib/tracker/rows";
import { cn } from "@/lib/utils";
import { EditableCell } from "./EditableCell";
import { ReminderDateCell } from "./ReminderDateCell";
import { StatusSelect } from "./StatusSelect";
import { DeleteRowButton } from "./DeleteRowButton";
import { TypedHoursNote } from "./TypedHoursNote";
import { ApplicationsCell, SiteName, type GridActions } from "./TrackerGrid";

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <span className="px-2 text-meta text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

/** Compact card layout for narrow screens (under 640px). */
export function TrackerCards({ rows, actions, today }: { rows: TrackerRow[]; actions: GridActions; today: string }) {
  const [newName, setNewName] = useState("");
  return (
    <div className="space-y-2">
      {rows.map((r) => {
        const overdue = isOverdue(r, today);
        return (
          <article key={r.key} className="rounded-lg border border-border bg-background p-2" aria-label={r.name}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <SiteName row={r} rowIndex={-1} onRename={(v) => actions.updateCell(r, "name", v)} />
              </div>
              <DeleteRowButton row={r} onDelete={actions.deleteRow} />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 px-1">
              <StatusSelect value={r.status} label={`Status for ${r.name}`} onChange={(v) => actions.updateCell(r, "status", v)} />
              {r.kind === "clinicalhours" && <ApplicationsCell row={r} actions={actions} />}
              <span className="text-meta tabular-nums text-muted-foreground">{r.hours ?? 0} h</span>
            </div>
            <div className="mt-1 grid grid-cols-2 gap-x-1">
              <Field label="Role" className="col-span-2">
                <EditableCell value={r.role} label={`Role for ${r.name}`} placeholder="Add role" className="h-11 text-base md:h-8 md:text-ui" onCommit={(v) => actions.updateCell(r, "role", v)} />
              </Field>
              <Field label="Applied">
                <EditableCell type="date" value={r.appliedOn ?? ""} label={`Applied date for ${r.name}`} className="h-11 text-base md:h-8 md:text-ui" onCommit={(v) => actions.updateCell(r, "applied", v)} />
              </Field>
              <Field label="Deadline">
                <ReminderDateCell type="date" value={r.deadline ?? ""} label={`Deadline for ${r.name}`} className="h-11 text-base md:h-8 md:text-ui" onCommit={(v) => actions.updateCell(r, "deadline", v)} />
              </Field>
              <Field label={overdue ? "Follow-up (overdue)" : "Follow-up"}>
                <ReminderDateCell
                  type="date"
                  value={r.followUp ?? ""}
                  label={`Follow-up date for ${r.name}${overdue ? " (overdue)" : ""}`}
                  className={cn("h-11 text-base md:h-8 md:text-ui", overdue && "bg-destructive-soft font-medium text-destructive")}
                  onCommit={(v) => actions.updateCell(r, "followUp", v)}
                />
              </Field>
              {r.kind === "custom" && (
                <Field label="Prior hours">
                  <EditableCell type="number" value={r.priorHours == null ? "" : String(r.priorHours)} label={`Prior hours for ${r.name} (typed, added to logged hours)`} placeholder="e.g. 10" className="h-11 text-base md:h-8 md:text-ui" onCommit={(v) => actions.updateCell(r, "hours", v)} />
                  <TypedHoursNote row={r} onConvert={actions.convertTypedHours} />
                </Field>
              )}
              <Field label="Contact">
                <EditableCell value={r.contactName} label={`Contact name for ${r.name}`} placeholder="Name" className="h-11 text-base md:h-8 md:text-ui" onCommit={(v) => actions.updateCell(r, "contactName", v)} />
              </Field>
              <Field label="Email">
                <EditableCell type="email" value={r.contactEmail} label={`Contact email for ${r.name}`} placeholder="Email" className="h-11 text-base md:h-8 md:text-ui" onCommit={(v) => actions.updateCell(r, "contactEmail", v)} />
              </Field>
              <Field label="Notes" className="col-span-2">
                <EditableCell value={r.notes} label={`Notes for ${r.name}`} placeholder="Add notes" className="h-11 text-base md:h-8 md:text-ui" onCommit={(v) => actions.updateCell(r, "notes", v)} />
              </Field>
            </div>
          </article>
        );
      })}
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const n = newName;
          if (!n.trim()) return;
          setNewName("");
          void actions.addCustom(n).then((ok) => !ok && setNewName(n));
        }}
      >
        <Input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={200} placeholder="Add your own clinic" aria-label="Add your own clinic" className="h-9" />
        <Button type="submit" size="sm" variant="secondary" disabled={!newName.trim()}>
          <Plus className="mr-1 h-3.5 w-3.5" aria-hidden />
          Add
        </Button>
      </form>
    </div>
  );
}
