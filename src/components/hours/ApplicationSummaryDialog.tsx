import { useEffect, useState } from "react";
import { toast as sonner } from "sonner";
import { Copy, Download, FileSpreadsheet } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import { CARE_LEVELS, type CareLevel } from "@/lib/path";
import { groupFields, hoursText, monthYear, summaryToCsv, summaryToHtml, summaryTotals, type SummaryGroup } from "@/lib/applicationSummary";
import { trackFeature } from "@/lib/tracking";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: SummaryGroup[];
  /** "AMCAS", "CASPA", or "your application". */
  systemName: string;
  /** False for neutral wording (high school, other): no named service, so no category claims. */
  systemNamed: boolean;
  /** Pre-PA: the PCE/HCE fix is offered. */
  careTracking: boolean;
  onAddContact: (g: SummaryGroup, name: string) => Promise<boolean>;
  onTagCare: (g: SummaryGroup, level: CareLevel) => Promise<boolean>;
  /** Signed in with recurring shifts: lets the student end the current experience on a date. */
  onSetEnd?: (g: SummaryGroup, date: string) => Promise<boolean>;
}

function saveFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function copy(label: string, value: string) {
  try {
    await navigator.clipboard.writeText(value);
    sonner.success(`Copied ${label.toLowerCase()}`, { duration: 2000 });
  } catch {
    sonner.error("Couldn't copy. Select the text and copy it.");
  }
}

/** The payoff: hours by place, grouped and worded the way the student's application service asks for them. */
export function ApplicationSummaryDialog({ open, onOpenChange, groups, systemName, systemNamed, careTracking, onAddContact, onTagCare, onSetEnd }: Props) {
  const [contact, setContact] = useState<Record<string, string>>({});
  const [endDate, setEndDate] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const totals = summaryTotals(groups);

  useEffect(() => {
    if (open) trackFeature("hours", "summary_opened", { experiences: groups.length });
    // Once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const stamp = new Date().toLocaleDateString("en-CA");
  const exportHtml = () => {
    trackFeature("hours", "summary_exported", { format: "html" });
    const generated = `Generated ${new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`;
    saveFile(`experience-summary-${stamp}.html`, summaryToHtml(groups, systemName, generated), "text/html;charset=utf-8");
    sonner.success("Downloaded. Open the file to print it or save it as a PDF.");
  };
  const exportCsv = () => {
    trackFeature("hours", "summary_exported", { format: "csv" });
    saveFile(`experience-summary-${stamp}.csv`, summaryToCsv(groups), "text/csv;charset=utf-8");
  };

  const fix = async (id: string, fn: () => Promise<boolean>) => {
    setBusy(id);
    try {
      if (!(await fn())) sonner.error("Couldn't save that. Try again in a moment.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Application summary</DialogTitle>
          <DialogDescription>
            Your hours grouped the way {systemName} asks for them. Copy a field straight into the application. The notes under each place are your own words, for reference.
          </DialogDescription>
        </DialogHeader>

        {groups.length === 0 ? (
          <p className="text-ui text-muted-foreground">Log a shift and it will show up here.</p>
        ) : (
          <>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-ui text-foreground">
                <span className="font-semibold tabular-nums">{Number(hoursText(totals.hours)).toLocaleString("en-US")} hours</span> in {totals.experiences} {totals.experiences === 1 ? "experience" : "experiences"}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={exportHtml}>
                  <Download className="mr-1.5 h-4 w-4" aria-hidden /> Download summary
                </Button>
                <Button size="sm" variant="outline" onClick={exportCsv}>
                  <FileSpreadsheet className="mr-1.5 h-4 w-4" aria-hidden /> CSV
                </Button>
              </div>
            </div>
            {systemNamed && (
              <p className="text-meta text-muted-foreground">
                {systemName === "AMCAS"
                  ? "These are the AMCAS experience type names we use. Match them to the dropdown in the current AMCAS application before you submit."
                  : `Category names follow ${systemName}'s own help pages. Check the current ${systemName} instructions before you submit.`}
              </p>
            )}

            <ul className="space-y-4">
              {groups.map((g) => (
                <li key={g.key} className="rounded-lg border border-border bg-surface">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-4 py-3">
                    <h3 className="min-w-0 truncate text-base font-semibold text-foreground">{g.name}</h3>
                    <span className="text-meta text-muted-foreground">
                      {g.sessions} {g.sessions === 1 ? "session" : "sessions"}
                    </span>
                  </div>
                  <dl className="divide-y divide-border">
                    {groupFields(g).map((f) => (
                      <div key={f.label} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2 text-ui sm:flex-nowrap">
                        <dt className="w-full shrink-0 text-muted-foreground sm:w-44">{f.label}</dt>
                        <dd className="min-w-0 flex-1 basis-0 break-words text-foreground">{f.value || <span className="text-muted-foreground">{f.emptyHint ?? "Not recorded"}</span>}</dd>
                        {f.value && (
                          <Button variant="ghost" size="sm" className="h-8 shrink-0 px-2" onClick={() => void copy(f.label, f.value)} aria-label={`Copy ${f.label.toLowerCase()} for ${g.name}`}>
                            <Copy className="h-4 w-4" aria-hidden />
                          </Button>
                        )}
                      </div>
                    ))}
                  </dl>

                  {g.hasImportedTotal && (
                    <p className="border-t border-border px-4 py-2 text-meta text-muted-foreground">
                      Includes hours you imported as a total for a period. The dates and the weekly average come from that period.
                    </p>
                  )}
                  {!g.category.exact && systemNamed && (
                    <p className="border-t border-border px-4 py-2 text-meta text-muted-foreground">
                      {systemName} has no category that matches this one, so this is our own label. Pick the closest one in the application.
                    </p>
                  )}
                  {systemName === "AADSAS" && g.category.label === "Volunteer" && (
                    <p className="border-t border-border px-4 py-2 text-meta text-muted-foreground">At a dental office this counts as Dental Experience instead.</p>
                  )}

                  {g.missing.length > 0 && (
                    <ul className="space-y-2 border-t border-border bg-surface-sunken/60 px-4 py-3">
                      {g.missing.map((m) => (
                        <li key={m.code} className="flex flex-col gap-2 text-ui sm:flex-row sm:items-center sm:justify-between">
                          <span className="text-foreground">{m.label}</span>
                          {m.code === "contact" && (
                            <form
                              className="flex w-full gap-2 sm:w-auto"
                              onSubmit={(e) => {
                                e.preventDefault();
                                const name = (contact[g.key] ?? "").trim();
                                if (name) void fix(g.key, () => onAddContact(g, name));
                              }}
                            >
                              <label className="sr-only" htmlFor={`contact-${g.key}`}>
                                Supervisor or contact name for {g.name}
                              </label>
                              <Input id={`contact-${g.key}`} className="h-9 min-w-0 flex-1 sm:w-56 sm:flex-none" placeholder="Supervisor name" maxLength={150} value={contact[g.key] ?? ""} onChange={(e) => setContact((c) => ({ ...c, [g.key]: e.target.value }))} />
                              <Button type="submit" size="sm" variant="secondary" disabled={busy === g.key || !(contact[g.key] ?? "").trim()}>
                                Add
                              </Button>
                            </form>
                          )}
                          {m.code === "care_level" && careTracking && (
                            <div className="flex flex-wrap gap-2">
                              {CARE_LEVELS.map((c) => (
                                <Button key={c.key} size="sm" variant="secondary" disabled={busy === g.key} onClick={() => void fix(g.key, () => onTagCare(g, c.key))}>
                                  {c.key.toUpperCase()}
                                </Button>
                              ))}
                            </div>
                          )}
                          {m.code === "end_date" && onSetEnd && (
                            <form
                              className="flex w-full items-center gap-2 sm:w-auto"
                              onSubmit={(e) => {
                                e.preventDefault();
                                const d = endDate[g.key];
                                if (d) void fix(g.key, () => onSetEnd(g, d));
                              }}
                            >
                              <label className="sr-only" htmlFor={`end-${g.key}`}>
                                End date for {g.name}
                              </label>
                              <DateInput id={`end-${g.key}`} className="h-9 min-w-0 flex-1 sm:w-40 sm:flex-none" min={g.start} value={endDate[g.key] ?? ""} onChange={(e) => setEndDate((d) => ({ ...d, [g.key]: e.target.value }))} />
                              <Button type="submit" size="sm" variant="secondary" disabled={busy === g.key || !endDate[g.key]}>
                                Set
                              </Button>
                            </form>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  {g.notes.length > 0 && (
                    <details className="border-t border-border px-4 py-2.5">
                      <summary className="cursor-pointer text-ui font-medium text-foreground">
                        Your notes <span className="font-normal text-muted-foreground">({g.notes.length})</span>
                      </summary>
                      <ul className="mt-2 space-y-2">
                        {g.notes.map((n, i) => (
                          <li key={`${n.date}-${i}`} className="text-ui">
                            <span className="text-meta tabular-nums text-muted-foreground">
                              {monthYear(n.date)} · {hoursText(n.hours)} h
                            </span>
                            <p className="whitespace-pre-wrap text-foreground">{n.text}</p>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
