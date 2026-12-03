import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, ArrowUpDown, Plus } from "lucide-react";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isOverdue, type SortColumn, type SortDir, type TrackerRow } from "@/lib/tracker/rows";
import type { EditableField } from "@/lib/tracker/patch";
import { cn } from "@/lib/utils";
import { EditableCell } from "./EditableCell";
import { ReminderDateCell } from "./ReminderDateCell";
import { StatusSelect } from "./StatusSelect";
import { DirectoryStatusChip, useDirectoryStatus } from "./DirectoryStatus";
import { SavedAlertToggle } from "./SavedAlertToggle";
import { DeleteRowButton } from "./DeleteRowButton";
import { TypedHoursNote } from "./TypedHoursNote";
import { addDaysISO, toISODate } from "@/lib/tracker/rows";
import { SavedNextStep } from "@/components/stickiness/SavedNextStep";
import { ListingSurvey } from "@/components/stickiness/ListingSurvey";

export interface GridActions {
  updateCell: (row: TrackerRow, field: EditableField, value: string) => Promise<boolean>;
  deleteRow: (row: TrackerRow) => Promise<boolean>;
  addCustom: (name: string) => Promise<boolean>;
  convertTypedHours?: (row: TrackerRow) => Promise<boolean>;
}

const COLUMNS: { key: SortColumn; label: string; className: string }[] = [
  { key: "site", label: "Site", className: "min-w-[14rem]" },
  { key: "role", label: "Role", className: "min-w-[9rem]" },
  { key: "status", label: "Status", className: "min-w-[8.5rem]" },
  { key: "applied", label: "Applied", className: "min-w-[8.5rem]" },
  { key: "deadline", label: "Deadline", className: "min-w-[8.5rem]" },
  { key: "followUp", label: "Follow-up", className: "min-w-[8.5rem]" },
  { key: "contact", label: "Contact", className: "min-w-[11rem]" },
  { key: "hours", label: "Hours", className: "min-w-[5rem] text-right" },
  { key: "notes", label: "Notes", className: "min-w-[14rem]" },
];

const cell = "border-b border-border px-1 py-1 align-middle";

export function SiteName({ row, onRename, rowIndex }: { row: TrackerRow; onRename?: (v: string) => void; rowIndex: number }) {
  if (row.kind === "custom") {
    return (
      <div className="flex items-center gap-1.5">
        <EditableCell value={row.name} label="Clinic name" rowIndex={rowIndex} column="name" maxLength={200} onCommit={(v) => onRename?.(v)} />
        {row.location && <span className="hidden max-w-[8rem] shrink-0 truncate text-meta text-muted-foreground lg:inline">{row.location}</span>}
        <span title="You added this place yourself" className="shrink-0 rounded-sm bg-muted px-1.5 py-0.5 text-meta text-muted-foreground">Yours</span>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-col px-2">
      {row.slug ? (
        <Link to={`/opportunities/${row.slug}`} className="truncate font-medium text-foreground hover:underline">
          {row.name}
        </Link>
      ) : (
        <span className="truncate font-medium">{row.name}</span>
      )}
      {row.location && <span className="truncate text-meta text-muted-foreground">{row.location}</span>}
    </div>
  );
}

function SortHead({ col, sort, dir, onSort }: { col: (typeof COLUMNS)[number]; sort: SortColumn | null; dir: SortDir; onSort: (c: SortColumn) => void }) {
  const active = sort === col.key;
  const Icon = !active ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  const first = col.key === "site";
  return (
    <TableHead
      scope="col"
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
      className={cn(
        "sticky top-0 h-9 border-b border-border bg-surface-sunken px-1 py-0",
        first ? "left-0 z-30" : "z-20",
        col.className,
      )}
    >
      <button
        type="button"
        onClick={() => onSort(col.key)}
        className={cn(
          "flex h-9 w-full items-center gap-1 px-2 text-meta font-semibold text-foreground hover:bg-accent",
          col.className.includes("text-right") && "justify-end",
        )}
      >
        {col.label}
        <Icon className={cn("h-3 w-3", active ? "text-foreground" : "text-muted-foreground/60")} aria-hidden />
      </button>
    </TableHead>
  );
}

export function TrackerGrid({
  rows,
  sort,
  dir,
  onSort,
  actions,
  today,
}: {
  rows: TrackerRow[];
  sort: SortColumn | null;
  dir: SortDir;
  onSort: (c: SortColumn) => void;
  actions: GridActions;
  today: string;
}) {
  const [newName, setNewName] = useState("");
  const add = async () => {
    const name = newName;
    if (!name.trim()) return;
    setNewName("");
    const ok = await actions.addCustom(name);
    if (!ok) setNewName(name);
  };

  return (
    <div className="max-h-[70vh] w-full overflow-auto rounded-lg border border-border bg-background">
      <table className="w-full min-w-max border-separate border-spacing-0 text-ui" aria-label="Application tracker">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {COLUMNS.slice(0, 8).map((c) => (
              <SortHead key={c.key} col={c} sort={sort} dir={dir} onSort={onSort} />
            ))}
            <TableHead scope="col" className="sticky top-0 z-20 h-9 min-w-[9.5rem] border-b border-border bg-surface-sunken px-3 py-0 text-meta font-semibold text-foreground">
              Applications
            </TableHead>
            <SortHead col={COLUMNS[8]} sort={sort} dir={dir} onSort={onSort} />
            <TableHead className="sticky top-0 z-20 h-9 w-12 border-b border-border bg-surface-sunken p-0">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r, i) => {
            const overdue = isOverdue(r, today);
            return (
              <TableRow key={r.key} className="group hover:bg-transparent">
                <TableCell className={cn(cell, "sticky left-0 z-10 bg-background group-hover:bg-surface")}>
                  <SiteName row={r} rowIndex={i} onRename={(v) => actions.updateCell(r, "name", v)} />
                </TableCell>
                <TableCell className={cell}>
                  <EditableCell value={r.role} label={`Role for ${r.name}`} placeholder="Add role" rowIndex={i} column="role" maxLength={200} onCommit={(v) => actions.updateCell(r, "role", v)} />
                </TableCell>
                <TableCell className={cell}>
                  <StatusSelect value={r.status} label={`Status for ${r.name}`} onChange={(v) => actions.updateCell(r, "status", v)} />
                </TableCell>
                <TableCell className={cell}>
                  <EditableCell type="date" value={r.appliedOn ?? ""} label={`Applied date for ${r.name}`} rowIndex={i} column="applied" onCommit={(v) => actions.updateCell(r, "applied", v)} />
                </TableCell>
                <TableCell className={cell}>
                  <ReminderDateCell type="date" value={r.deadline ?? ""} label={`Deadline for ${r.name}`} rowIndex={i} column="deadline" onCommit={(v) => actions.updateCell(r, "deadline", v)} />
                </TableCell>
                <TableCell className={cell}>
                  <ReminderDateCell
                    type="date"
                    value={r.followUp ?? ""}
                    label={`Follow-up date for ${r.name}${overdue ? " (overdue)" : ""}`}
                    rowIndex={i}
                    column="followUp"
                    className={cn(overdue && "bg-destructive-soft font-medium text-destructive")}
                    onCommit={(v) => actions.updateCell(r, "followUp", v)}
                  />
                </TableCell>
                <TableCell className={cell}>
                  <EditableCell value={r.contactName} label={`Contact name for ${r.name}`} placeholder="Name" rowIndex={i} column="contactName" maxLength={200} className="h-6" onCommit={(v) => actions.updateCell(r, "contactName", v)} />
                  <EditableCell type="email" value={r.contactEmail} label={`Contact email for ${r.name}`} placeholder="Email" rowIndex={i} column="contactEmail" maxLength={320} className="h-6 text-meta" onCommit={(v) => actions.updateCell(r, "contactEmail", v)} />
                </TableCell>
                <TableCell className={cell}>
                  {r.kind === "custom" ? (
                    <>
                      <EditableCell type="number" align="right" value={r.priorHours == null ? "" : String(r.priorHours)} label={`Prior hours for ${r.name} (typed, added to logged hours)`} placeholder="e.g. 10" rowIndex={i} column="hours" onCommit={(v) => actions.updateCell(r, "hours", v)} />
                      <TypedHoursNote row={r} onConvert={actions.convertTypedHours} />
                    </>
                  ) : (
                    <span className="block px-2 text-right tabular-nums" title="Sum of your logged hours at this site">
                      {r.hours ?? 0}
                    </span>
                  )}
                </TableCell>
                <TableCell className={cn(cell, "px-3")}>
                  <ApplicationsCell row={r} actions={actions} />
                </TableCell>
                <TableCell className={cell}>
                  <EditableCell value={r.notes} label={`Notes for ${r.name}`} placeholder="Add notes" rowIndex={i} column="notes" maxLength={5000} onCommit={(v) => actions.updateCell(r, "notes", v)} />
                </TableCell>
                <TableCell className={cn(cell, "w-12 text-center")}>
                  <DeleteRowButton row={r} onDelete={actions.deleteRow} />
                </TableCell>
              </TableRow>
            );
          })}
          <TableRow className="hover:bg-transparent">
            <TableCell colSpan={COLUMNS.length + 2} className="sticky left-0 border-0 p-1">
              <form
                className="flex max-w-md items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void add();
                }}
              >
                <Input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  maxLength={200}
                  placeholder="Add your own clinic (type a name, press Enter)"
                  aria-label="Add your own clinic"
                  className="h-8"
                />
                <Button type="submit" size="sm" variant="secondary" disabled={!newName.trim()}>
                  <Plus className="mr-1 h-3.5 w-3.5" aria-hidden />
                  Add
                </Button>
              </form>
            </TableCell>
          </TableRow>
        </TableBody>
      </table>
    </div>
  );
}

/** Applications column is a separate cell component so the grid stays readable. */
export function ApplicationsCell({ row, actions }: { row: TrackerRow; actions?: GridActions }) {
  const { data } = useDirectoryStatus(row.kind === "clinicalhours" ? row.slug : null);
  if (row.kind !== "clinicalhours") return <span className="text-muted-foreground" aria-label="Not applicable">-</span>;
  // A saved place whose listing closed: offer the two sensible next moves right here.
  const closed = data?.status === "closed" && !["Archived", "Rejected", "Accepted"].includes(row.status);
  return (
    <div>
      <span className="inline-flex items-center gap-1.5">
        <DirectoryStatusChip slug={row.slug} />
        <SavedAlertToggle compact opportunityId={row.opportunityId} slug={row.slug} trackerStatus={row.status} />
      </span>
      {closed && actions && (
        <span className="mt-1 flex flex-wrap gap-x-2 text-meta">
          <button type="button" className="link" onClick={() => void actions.updateCell(row, "status", "Archived")}>
            Archive
          </button>
          {!row.followUp && (
            <button type="button" className="link" onClick={() => void actions.updateCell(row, "followUp", addDaysISO(toISODate(new Date()), 30))}>
              Follow up in 30 days
            </button>
          )}
        </span>
      )}
      {actions && <SavedNextStep row={row} updateCell={actions.updateCell} />}
      {row.opportunityId && (
        <ListingSurvey opportunityId={row.opportunityId} placeName={row.name} context="saved_row" trackerStatus={row.status} className="mt-2 border-0 p-0" />
      )}
    </div>
  );
}
