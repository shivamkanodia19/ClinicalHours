import { useMemo, useRef, useState } from "react";
import { Sparkles, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LlmPromptHelper } from "@/components/import/LlmPromptHelper";
import { TRACKER_IMPORT_PROMPT } from "@/lib/import/llmPrompts";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { flagAlreadyTracked, parseImport, type ImportResult } from "@/lib/tracker/csv";
import { Checkbox } from "@/components/ui/checkbox";
import { formatShortDate } from "@/lib/tracker/rows";
import { useToast } from "@/hooks/use-toast";

const MAX_ROWS = 500;
const MAX_BYTES = 1_000_000;

export function ImportButton({
  onImport,
  existingNames = [],
}: {
  onImport: (rows: ImportResult["rows"]) => Promise<number>;
  /** Names already in the tracker, so the preview can flag places that would be added twice. */
  existingNames?: string[];
}) {
  const input = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [chooser, setChooser] = useState(false);
  const [pasted, setPasted] = useState("");
  const [fromHelper, setFromHelper] = useState(false);
  const [importDuplicates, setImportDuplicates] = useState(false);
  const dupFlags = useMemo(() => (result ? flagAlreadyTracked(result.rows, existingNames) : []), [result, existingNames]);
  const dupCount = dupFlags.filter(Boolean).length;
  const toImport = useMemo(() => (result ? result.rows.filter((_, i) => importDuplicates || !dupFlags[i]) : []), [result, dupFlags, importDuplicates]);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      toast({ title: "That file is too large (1 MB max)", variant: "destructive" });
      return;
    }
    load(await file.text());
  };

  const load = (text: string) => {
    const r = parseImport(text.trim().replace(/^```[a-z]*\s*\n?|\n?```\s*$/gi, ""));
    if (r.missingSiteColumn) {
      toast({ title: "Couldn't find a Site column", description: "Add a header row with Site, Role, Status, Applied, Deadline, Follow-up, Contact, Hours, Notes.", variant: "destructive" });
      return;
    }
    if (r.rows.length === 0) {
      toast({ title: "No rows to import", variant: "destructive" });
      return;
    }
    setChooser(false);
    setImportDuplicates(false);
    setResult({ ...r, rows: r.rows.slice(0, MAX_ROWS), skipped: r.skipped + Math.max(0, r.rows.length - MAX_ROWS) });
  };

  const confirm = async () => {
    if (!result || toImport.length === 0) return;
    setBusy(true);
    const n = await onImport(toImport);
    setBusy(false);
    if (n > 0) {
      toast({ title: `Imported ${n} ${n === 1 ? "row" : "rows"}` });
      setResult(null);
      setPasted("");
    }
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv,text/plain"
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose a CSV file to import"
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          setFromHelper(false);
          setChooser(true);
        }}
      >
        <Upload className="mr-1 h-3.5 w-3.5" aria-hidden />
        Import
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          setFromHelper(true);
          setChooser(true);
        }}
      >
        <Sparkles className="mr-1 h-3.5 w-3.5" aria-hidden />
        Format with ChatGPT
      </Button>
      <Dialog open={chooser} onOpenChange={setChooser}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Import your clinics</DialogTitle>
            <DialogDescription>
              Upload a CSV or paste one. Columns: Site, Role, Status, Applied, Deadline, Follow-up, Contact, Hours, Notes. Only Site is required.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <LlmPromptHelper
              prompt={TRACKER_IMPORT_PROMPT}
              then="Paste the CSV it gives you in the box below and press Preview."
              feature="tracker"
              focusCopy={fromHelper}
            />
            <div>
              <Label htmlFor="tracker-import-text" className="mb-1 block text-sm">
                Step 2: Paste CSV
              </Label>
              <Textarea
                id="tracker-import-text"
                rows={6}
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                placeholder={"Site,Role,Status,Applied,Hours\nSt. David's Medical Center,Volunteer,Applied,2025-09-02,\nPeople's Community Clinic,Scribe,Accepted,,120"}
                className="font-mono text-meta"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" onClick={() => load(pasted)} disabled={!pasted.trim()}>
                Preview
              </Button>
              <span className="text-meta text-muted-foreground">or</span>
              <Button type="button" size="sm" variant="outline" onClick={() => input.current?.click()}>
                Choose a CSV file
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={!!result} onOpenChange={(o) => !o && !busy && setResult(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Import {toImport.length} {toImport.length === 1 ? "row" : "rows"}?</DialogTitle>
            <DialogDescription>
              They're added as your own clinics.
              {result && result.skipped > 0 ? ` ${result.skipped} blank or extra rows are skipped (500 max).` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-64 overflow-auto rounded-md border border-border">
            <table className="w-full text-meta">
              <thead className="sticky top-0 bg-surface-sunken text-left">
                <tr>
                  <th className="px-2 py-1.5">Site</th>
                  <th className="px-2 py-1.5">Role</th>
                  <th className="px-2 py-1.5">Status</th>
                  <th className="px-2 py-1.5">Applied</th>
                  <th className="px-2 py-1.5">Deadline</th>
                  <th className="px-2 py-1.5">Follow-up</th>
                  <th className="px-2 py-1.5 text-right">Hours</th>
                  <th className="px-2 py-1.5">Notes</th>
                </tr>
              </thead>
              <tbody>
                {result?.rows.slice(0, 8).map((r, i) => (
                  <tr key={i} className="border-t border-border">
                    <td className="px-2 py-1">
                      {r.organization_name}
                      {dupFlags[i] && (
                        <span className="ml-1.5 rounded-sm bg-warning-soft px-1 py-0.5 text-warning">
                          Already in your tracker{importDuplicates ? "" : ", skipped"}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-1">{r.role_title ?? ""}</td>
                    <td className="px-2 py-1">{r.status}</td>
                    <td className="px-2 py-1 tabular-nums">{formatShortDate(r.applied_on)}</td>
                    <td className="px-2 py-1 tabular-nums">{formatShortDate(r.deadline)}</td>
                    <td className="px-2 py-1 tabular-nums">{formatShortDate(r.follow_up_on)}</td>
                    <td className="px-2 py-1 text-right tabular-nums">{r.hours ?? ""}</td>
                    <td className="max-w-[10rem] truncate px-2 py-1">{r.notes ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {result && result.rows.length > 8 && <p className="border-t border-border px-2 py-1.5 text-meta text-muted-foreground">and {result.rows.length - 8} more</p>}
          </div>
          {dupCount > 0 && (
            <div className="flex items-start gap-2 rounded-md border border-border bg-surface-sunken p-2 text-meta">
              <Checkbox
                id="tracker-import-dups"
                checked={importDuplicates}
                onCheckedChange={(c) => setImportDuplicates(c === true)}
                className="mt-0.5"
              />
              <Label htmlFor="tracker-import-dups" className="font-normal text-muted-foreground">
                {dupCount} {dupCount === 1 ? "row is" : "rows are"} already in your tracker and will be skipped. Check this to import {dupCount === 1 ? "it" : "them"} anyway as new rows.
              </Label>
            </div>
          )}
          {result && result.warnings.length > 0 && (
            <div role="alert" className="max-h-32 overflow-auto rounded-md border border-warning/40 bg-warning/10 p-2 text-meta">
              <p className="font-medium text-foreground">
                {result.warnings.length} {result.warnings.length === 1 ? "cell needs" : "cells need"} a look. You can still import; these cells import blank or as Saved.
              </p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                {result.warnings.slice(0, 10).map((w, i) => (
                  <li key={i}>
                    Row {w.row} ({w.site}), {w.field}: {w.message}
                  </li>
                ))}
                {result.warnings.length > 10 && <li>and {result.warnings.length - 10} more</li>}
              </ul>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setResult(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={confirm} disabled={busy || toImport.length === 0}>
              {busy ? "Importing..." : toImport.length === 0 ? "Nothing new to import" : `Import ${toImport.length} ${toImport.length === 1 ? "row" : "rows"}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
