import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { toast as sonner } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { LlmPromptHelper } from "@/components/import/LlmPromptHelper";
import { useAuth } from "@/hooks/useAuth";
import { usePath } from "@/components/profile/usePath";
import { CARE_LEVELS, tracksCareLevel, type CareLevel } from "@/lib/path";
import { UNSPECIFIED_PLACE } from "@/lib/hoursMatching";
import { invalidateHoursQueries } from "@/lib/hoursQueries";
import { formatDisplayDate } from "@/lib/journal/dates";
import { trackFeature } from "@/lib/tracking";
import { toISODate } from "@/lib/journal/dates";
import { HOURS_IMPORT_PROMPT } from "@/lib/import/llmPrompts";
import {
  FIELD_LABELS,
  MAX_IMPORT_ROWS,
  flagDuplicates,
  matchRowsToPlaces,
  parseHoursInput,
  parseLooseDate,
  problemMessage,
  usDate,
  summarizeRows,
  summaryText,
  validateHoursRow,
  type HoursDraft,
  type HoursField,
  type HoursParseResult,
  type TableMapping,
} from "@/lib/import/hoursImport";
import { deleteImported, ImportRollbackError, insertImported, loadImportContext, type ImportContext } from "./hoursImportData";

const MAX_FILE_BYTES = 1_000_000;
const PICKER_FIELDS: HoursField[] = ["date", "organization", "hours", "activity", "supervisor", "notes"];
const SAMPLE = "Date\tPlace\tHours\n3/3/2025\tMercy General\t4\n3/10/2025\tMercy General\t3.5";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where it was opened from, for tracking: "hours_page", "dashboard_card", "dashboard_popup", "log_dialog". */
  source: string;
  /** Called after an import and after an undo, so the page behind can reload its numbers. */
  onImported?: () => void;
}

const selectClass = "h-8 w-full rounded-md border border-border-strong bg-surface px-2 text-sm";

/**
 * Import hours in three steps: paste or upload, check (fix problems on the spot), import. A summary toast with Undo
 * follows. When the text cannot be read, the AI prompt appears right there as the fallback.
 */
export function HoursImportDialog({ open, onOpenChange, source, onImported }: Props) {
  const { user, isGuest } = useAuth();
  const userId = user && !isGuest ? user.id : null;
  const path = usePath();
  const careTracking = !!userId && tracksCareLevel(path);
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<HoursParseResult | null>(null);
  const [failed, setFailed] = useState(false);
  const [rows, setRows] = useState<HoursDraft[]>([]);
  const [include, setInclude] = useState<Record<number, boolean>>({});
  const [ctx, setCtx] = useState<ImportContext>({ existing: [], places: [], existingFailed: false });
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const stepTitleRef = useRef<HTMLHeadingElement>(null);
  const today = toISODate(new Date());

  const reset = () => {
    setText("");
    setParsed(null);
    setFailed(false);
    setRows([]);
    setInclude({});
    setFileName(null);
    setFileError(null);
    setSaving(false);
    setSaveError(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  /** Back to step 1 with the pasted text kept. */
  const back = () => {
    setParsed(null);
    setFailed(false);
    setRows([]);
    setInclude({});
    setSaveError(null);
  };

  // Opening: start clean, count it, and load what is needed for place matching and duplicate checks.
  useEffect(() => {
    if (!open) return;
    reset();
    trackFeature("hours", "import_opened", { source });
    let cancelled = false;
    void loadImportContext(userId)
      .then((c) => !cancelled && setCtx(c))
      .catch(() => !cancelled && setCtx({ existing: [], places: [], existingFailed: true }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset and source are stable for one opening
  }, [open, userId]);

  const dupFlags = useMemo(() => flagDuplicates(rows, ctx.existing), [rows, ctx.existing]);
  const matches = useMemo(() => matchRowsToPlaces(rows, ctx.places), [rows, ctx.places]);
  const problems = useMemo(() => rows.map((r) => validateHoursRow(r, today)), [rows, today]);

  const importable = rows.map((r, i) => problems[i].length === 0 && include[r.id] !== false && !(dupFlags[i] && include[r.id] !== true));
  const toImport = rows.filter((_, i) => importable[i]);
  const summary = summarizeRows(toImport);
  const fixCount = problems.filter((p) => p.length > 0).length;
  const needPlaceIds = rows.filter((r) => !r.organization.trim()).map((r) => r.id);
  const dupCount = dupFlags.filter((d, i) => d && problems[i].length === 0).length;

  const run = (raw: string, mapping?: TableMapping) => {
    setSaveError(null);
    const res = parseHoursInput(raw, { mapping });
    setParsed(res);
    if (!res.readable) {
      setRows([]);
      setFailed(true);
      trackFeature("hours", "import_parsed", { rows: 0, problems: 0, readable: false, mode: res.mode });
      return;
    }
    setFailed(false);
    setRows(res.rows);
    setInclude({});
    const problemCount = res.rows.filter((r) => validateHoursRow(r, today).length > 0).length;
    trackFeature("hours", "import_parsed", { rows: res.rows.length, problems: problemCount, readable: true, mode: res.mode });
    setTimeout(() => stepTitleRef.current?.focus(), 0);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setFileError(null);
    if (file.size > MAX_FILE_BYTES) {
      setFileError("That file is too large (1 MB max).");
      return;
    }
    if (!/\.(csv|tsv|txt|md)$/i.test(file.name)) {
      setFileError("Use a .csv, .tsv or .txt file. From Excel or Sheets, use File > Download > CSV.");
      return;
    }
    const content = await file.text();
    setFileName(file.name);
    setText(content);
    run(content);
  };

  const patchRow = (id: number, patch: Partial<HoursDraft>) => setRows((cur) => cur.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  /** The date cell is plain text so it can always be reached and fixed. What reads as a date is parsed as it is typed. */
  const editDate = (r: HoursDraft, text: string) => {
    const date = parseLooseDate(text, new Date(), "start") ?? "";
    patchRow(r.id, { rawDate: text, date });
  };
  /** Every row can be taken out of the import, flagged or not: a row is never stuck. */
  const removeRow = (id: number) => {
    setRows((cur) => cur.filter((r) => r.id !== id));
    setInclude(({ [id]: _gone, ...rest }) => rest);
  };
  const fillUnspecified =(ids: number[]) => setRows((cur) => cur.map((r) => (ids.includes(r.id) ? { ...r, organization: UNSPECIFIED_PLACE } : r)));
  const tagAll = (level: CareLevel | null) => setRows((cur) => cur.map((r) => ({ ...r, care_level: level })));

  const doImport = async () => {
    if (!toImport.length || saving) return;
    setSaving(true);
    setSaveError(null);
    const items = toImport.map((row) => ({ row, placeId: matches[rows.indexOf(row)]?.id ?? null }));
    try {
      const ids = await insertImported(userId, items);
      const done = summarizeRows(toImport);
      trackFeature("hours", "import_completed", { rows: done.sessions, hours: Math.round(done.hours), places: done.places, source });
      void invalidateHoursQueries(qc);
      onImported?.();
      onOpenChange(false);
      sonner.success(summaryText(done), {
        duration: 30_000,
        action: {
          label: "Undo",
          onClick: () => {
            void deleteImported(userId, ids).then((ok) => {
              trackFeature("hours", "import_undo", { rows: ids.length, ok });
              void invalidateHoursQueries(qc);
              onImported?.();
              if (ok) sonner.success("Import undone. Those sessions are removed.");
              else sonner.error("Couldn't remove all of them. Check your connection and try Undo again from the Hours page.");
            });
          },
        },
      });
    } catch (err) {
      setSaving(false);
      setSaveError(
        err instanceof ImportRollbackError
          ? `The import stopped part way and ${err.ids.length} ${err.ids.length === 1 ? "session was" : "sessions were"} saved. Check the Hours page and remove any you don't want.`
          : "Nothing was saved. Check your connection and try again.",
      );
    }
  };

  const showHelper = failed;
  const inCheck = !!parsed && !failed && rows.length > 0;

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle ref={stepTitleRef} tabIndex={-1} className="outline-none">
            Import your hours
          </DialogTitle>
          <DialogDescription>
            {inCheck
              ? "Step 2 of 3: Check. Fix anything marked, untick what you don't want, then import."
              : "Step 1 of 3: Paste or upload. Cells from Google Sheets or Excel, a CSV file, or plain notes all work."}
          </DialogDescription>
        </DialogHeader>

        {!inCheck ? (
          <div className="space-y-3">
            <div>
              <label htmlFor="hours-import-text" className="mb-1 block text-sm font-medium">
                Paste your hours
              </label>
              <Textarea
                id="hours-import-text"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setFileName(null);
                }}
                rows={8}
                placeholder={`${SAMPLE}\n\nor just: 3/3/2025 Mercy General 4 hours`}
                className="font-mono text-meta"
              />
              <p className="mt-1 text-meta text-muted-foreground">
                Include dates, the place and hours if you can. Only have a total? Write the period, like 1/2/2024 to 5/30/2024, and the hours.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" onClick={() => run(text)} disabled={!text.trim()}>
                Check my hours
              </Button>
              <span className="text-meta text-muted-foreground">or</span>
              <input
                ref={fileRef}
                id="hours-import-file"
                type="file"
                accept=".csv,.tsv,.txt,.md,text/csv,text/plain"
                className="sr-only"
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
              <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
                Upload a CSV file
              </Button>
              <label htmlFor="hours-import-file" className="sr-only">
                Upload a .csv, .tsv or .txt file
              </label>
              {fileName && <span className="text-meta text-muted-foreground">{fileName}</span>}
            </div>
            {fileError && (
              <p role="alert" className="text-sm text-destructive">
                {fileError}
              </p>
            )}

            {showHelper && (
              <div className="space-y-3" role="status">
                <p className="text-sm font-medium text-foreground">
                  {parsed?.headerDetected && parsed.headers.length
                    ? "We couldn't find a column with hours in it."
                    : "We couldn't read hours in that."}
                </p>
                {parsed?.headerDetected && parsed.headers.length > 0 && (
                  <ColumnPicker
                    headers={parsed.headers}
                    mapping={parsed.mapping}
                    onChange={(m) => run(text, m)}
                    fields={PICKER_FIELDS}
                  />
                )}
                <LlmPromptHelper
                  title="Can't read this? Let ChatGPT or Claude tidy it."
                  prompt={HOURS_IMPORT_PROMPT}
                  then="paste the answer in the box above and press Check my hours"
                  feature="hours"
                  onCopied={() => trackFeature("hours", "import_prompt_copied", { source })}
                />
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm" aria-live="polite">
              <strong className="tabular-nums">{rows.length}</strong> {rows.length === 1 ? "session" : "sessions"} found
              {fileName ? <> in <span className="text-muted-foreground">{fileName}</span></> : null}.
              {fixCount > 0 && <span className="text-destructive"> {fixCount} need{fixCount === 1 ? "s" : ""} a fix and will be skipped until fixed.</span>}
              {dupCount > 0 && <span className="text-muted-foreground"> {dupCount} already in your log (skipped).</span>}
              {parsed && parsed.dropped > 0 && <span className="text-muted-foreground"> {parsed.dropped} blank or total line{parsed.dropped === 1 ? "" : "s"} skipped.</span>}
              {parsed && parsed.overCap > 0 && (
                <span className="text-destructive"> Only the first {MAX_IMPORT_ROWS} are shown. Import again for the rest.</span>
              )}
            </p>
            {ctx.existingFailed && <p className="text-meta text-muted-foreground">Couldn't check your log for repeats, so look for duplicates yourself.</p>}

            {parsed && (parsed.ignoredColumns.length > 0 || parsed.headers.length > 0) && (
              <details className="rounded-md border border-border px-3 py-2 text-meta">
                <summary className="cursor-pointer font-medium text-foreground">
                  Columns{parsed.ignoredColumns.length ? ` (ignored: ${parsed.ignoredColumns.join(", ")})` : ""}
                </summary>
                <div className="pt-2">
                  <ColumnPicker headers={parsed.headers} mapping={parsed.mapping} onChange={(m) => run(text, m)} fields={PICKER_FIELDS} />
                  <p className="mt-1 text-muted-foreground">Changing a column re-reads the paste and clears edits you made below.</p>
                </div>
              </details>
            )}

            {(careTracking || needPlaceIds.length > 1) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-border px-3 py-2 text-meta">
                {careTracking && (
                  <label className="flex items-center gap-2">
                    <span className="font-medium text-foreground">Tag all rows</span>
                    <select
                      className="h-8 rounded-md border border-border-strong bg-surface px-2 text-meta"
                      value=""
                      aria-label="Tag every row as patient care or healthcare"
                      onChange={(e) => {
                        if (e.target.value === "") return;
                        tagAll(e.target.value === "none" ? null : (e.target.value as CareLevel));
                      }}
                    >
                      <option value="">Choose...</option>
                      {CARE_LEVELS.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                      <option value="none">Not tagged</option>
                    </select>
                    <span className="text-muted-foreground">PCE is hands-on care. HCE is around care.</span>
                  </label>
                )}
                {needPlaceIds.length > 1 && (
                  <button type="button" className="link" onClick={() => fillUnspecified(needPlaceIds)}>
                    Use {UNSPECIFIED_PLACE} for the {needPlaceIds.length} rows with no place
                  </button>
                )}
              </div>
            )}

            <ul className="max-h-[48dvh] divide-y divide-border overflow-auto rounded-md border border-border" aria-label="Sessions to import">
              {rows.map((r, i) => {
                const p = problems[i];
                const dup = dupFlags[i];
                const place = matches[i];
                const on = importable[i];
                const n = i + 1;
                return (
                  <li key={r.id} className={`relative grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 p-2.5 pr-11 sm:grid-cols-[auto_9.5rem_1fr_5.5rem] sm:items-start ${p.length ? "bg-destructive/5" : ""}`}>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-1.5 top-1.5 h-8 w-8 text-muted-foreground"
                      aria-label={`Remove row ${n} from the import`}
                      onClick={() => removeRow(r.id)}
                    >
                      <X className="h-4 w-4" aria-hidden />
                    </Button>
                    <Checkbox
                      checked={on}
                      disabled={p.length > 0}
                      onCheckedChange={(v) => setInclude((cur) => ({ ...cur, [r.id]: v === true }))}
                      aria-label={`Import row ${n}`}
                      className="mt-2 sm:mt-2.5"
                    />
                    <Input
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={r.rawDate ?? (r.date ? usDate(r.date) : "")}
                      placeholder="M/D/YYYY"
                      aria-label={`Date, row ${n}`}
                      aria-invalid={p.includes("missing_date") || p.includes("invalid_date") || p.includes("future_date")}
                      onChange={(e) => editDate(r, e.target.value)}
                      className="h-9"
                    />
                    <div className="col-span-2 min-w-0 sm:col-span-1">
                      <Input
                        value={r.organization}
                        maxLength={150}
                        aria-label={`Place, row ${n}`}
                        aria-invalid={p.includes("missing_org")}
                        placeholder="Place name"
                        onChange={(e) => patchRow(r.id, { organization: e.target.value })}
                        className="h-9"
                      />
                      {place && <p className="mt-0.5 truncate text-meta text-success">Matches your saved place: {place.name}</p>}
                    </div>
                    <Input
                      type="number"
                      inputMode="decimal"
                      step={0.25}
                      min={0}
                      value={r.hours ?? ""}
                      aria-label={`Hours, row ${n}`}
                      aria-invalid={p.includes("missing_hours") || p.includes("hours_over_24")}
                      onChange={(e) => patchRow(r.id, { hours: e.target.value === "" ? null : Number(e.target.value) })}
                      className="col-span-2 h-9 sm:col-span-1"
                      placeholder="Hours"
                    />
                    <div className="col-span-2 space-y-1 text-meta sm:col-start-2 sm:col-span-3">
                      {careTracking && (
                        <label className="flex items-center gap-2 text-muted-foreground">
                          <span>Care level</span>
                          <select
                            className="h-7 rounded-md border border-border-strong bg-surface px-1.5 text-meta"
                            value={r.care_level ?? ""}
                            aria-label={`Care level, row ${n}`}
                            onChange={(e) => patchRow(r.id, { care_level: e.target.value === "" ? null : (e.target.value as CareLevel) })}
                          >
                            <option value="">Not tagged</option>
                            {CARE_LEVELS.map((c) => (
                              <option key={c.key} value={c.key}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {p.length > 0 && (
                        <ul role="alert" className="space-y-0.5 font-medium text-destructive">
                          {p.map((x) => (
                            <li key={x}>
                              {problemMessage(x, r, today)}
                              {x === "missing_org" && (
                                <>
                                  {" "}
                                  <button type="button" className="link font-medium" onClick={() => fillUnspecified([r.id])}>
                                    Use {UNSPECIFIED_PLACE}
                                  </button>
                                </>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                      {r.isTotal && p.length === 0 && (
                        <p className="text-muted-foreground">
                          {r.period
                            ? `Total for ${formatDisplayDate(r.period.start)} to ${formatDisplayDate(r.period.end)}. Added as one entry dated ${formatDisplayDate(r.date)}${
                                r.period.end > today ? " (today, because the period is still running)" : ""
                              }.`
                            : `A total, added as one entry dated ${formatDisplayDate(r.date)}.`}
                        </p>
                      )}
                      {r.organization === UNSPECIFIED_PLACE && p.length === 0 && (
                        <p className="text-muted-foreground">No place was given, so this is saved as {UNSPECIFIED_PLACE} and is not counted as a place. Type the real place to change it.</p>
                      )}
                      {dup && p.length === 0 && (
                        <p className="text-muted-foreground">
                          Already in your log{include[r.id] === true ? ". Will be added again." : ". Skipped. Tick the box to add it anyway."}
                        </p>
                      )}
                      {p.length === 0 && !dup && !r.isTotal && r.notes && <p className="text-muted-foreground">{r.notes.slice(0, 90)}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
            {saveError && (
              <p role="alert" className="text-sm text-destructive">
                {saveError}
              </p>
            )}
          </div>
        )}

        {inCheck && (
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="ghost" onClick={back} disabled={saving}>
              Back
            </Button>
            <Button type="button" onClick={() => void doImport()} disabled={saving || toImport.length === 0}>
              {saving ? "Importing..." : toImport.length === 0 ? "Nothing to import yet" : `Import ${toImport.length} ${toImport.length === 1 ? "session" : "sessions"}`}
            </Button>
            {toImport.length > 0 && !saving && (
              <span className="self-center text-meta text-muted-foreground sm:mr-auto">
                {summary.hours} {summary.hours === 1 ? "hour" : "hours"} across {summary.places} {summary.places === 1 ? "place" : "places"}
              </span>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ColumnPicker({
  headers,
  mapping,
  onChange,
  fields,
}: {
  headers: string[];
  mapping: TableMapping;
  onChange: (m: TableMapping) => void;
  fields: HoursField[];
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {fields.map((f) => (
        <label key={f} className="text-meta">
          <span className="mb-0.5 block text-muted-foreground">{FIELD_LABELS[f]}</span>
          <select
            className={selectClass}
            value={mapping[f] ?? ""}
            onChange={(e) => {
              const next = { ...mapping };
              if (e.target.value === "") delete next[f];
              else next[f] = Number(e.target.value);
              onChange(next);
            }}
          >
            <option value="">(none)</option>
            {headers.map((h, i) => (
              <option key={`${h}-${i}`} value={i}>
                {h || `Column ${i + 1}`}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}

export default HoursImportDialog;
