import { useMemo, useRef, useState } from "react";
import { Sparkles, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { trackFeature } from "@/lib/tracking";
import { formatDisplayDate } from "@/lib/journal/dates";
import { LlmPromptHelper } from "@/components/import/LlmPromptHelper";
import { JOURNAL_IMPORT_PROMPT } from "@/lib/import/llmPrompts";
import { kindFromFilename, readFileText } from "@/lib/journal/fileText";
import {
  detectCsvMapping,
  parseCsvRows,
  parseCsvText,
  splitDocument,
  type CsvField,
  type CsvMapping,
} from "@/lib/journal/parse";
import { MAX_IMPORT_ENTRIES, type JournalDraft, type JournalSource } from "@/lib/journal/types";
import { PartialInsertError, useJournalMutations } from "./useJournal";

type Format = "paste" | "text" | "docx" | "csv";
const SOURCE: Record<Format, JournalSource> = {
  paste: "import_paste",
  text: "import_text",
  docx: "import_docx",
  csv: "import_csv",
};

const FIELD_LABELS: Record<CsvField, string> = {
  date: "Date",
  title: "Title",
  body: "Entry text",
  site: "Site",
  hours: "Hours",
  tags: "Tags",
};

interface CsvState {
  headers: string[];
  rows: Record<string, string>[];
  mapping: CsvMapping;
}

export function JournalImportDialog() {
  const { bulkInsert } = useJournalMutations();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [fromHelper, setFromHelper] = useState(false);
  const [text, setText] = useState("");
  const [format, setFormat] = useState<Format>("paste");
  const [fileName, setFileName] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<JournalDraft[] | null>(null);
  const [csv, setCsv] = useState<CsvState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setText("");
    setFormat("paste");
    setFileName(null);
    setDrafts(null);
    setCsv(null);
    setError(null);
    setLoading(false);
    setSaving(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  const capped = useMemo(() => (drafts ?? []).slice(0, MAX_IMPORT_ENTRIES), [drafts]);
  const overCap = (drafts?.length ?? 0) > MAX_IMPORT_ENTRIES;

  const previewPaste = () => {
    setError(null);
    const out = splitDocument(text.trim().replace(/^```[a-z]*\s*\n?|\n?```\s*$/gi, ""));
    if (!out.length) {
      setError("Nothing to import yet. Paste some text first.");
      return;
    }
    setFormat("paste");
    setDrafts(out);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const kind = kindFromFilename(file.name);
    if (!kind) {
      setError("Use a .txt, .md, .docx or .csv file.");
      return;
    }
    setLoading(true);
    try {
      const content = await readFileText(file, kind);
      setFileName(file.name);
      if (kind === "csv") {
        const parsed = parseCsvText(content);
        if (!parsed.headers.length) throw new Error(parsed.error ?? "Couldn't read columns from that CSV.");
        const mapping = detectCsvMapping(parsed.headers);
        setCsv({ headers: parsed.headers, rows: parsed.rows, mapping });
        setDrafts(parseCsvRows(parsed.rows, mapping));
        setFormat("csv");
      } else {
        const out = splitDocument(content);
        if (!out.length) throw new Error("That file has no text to import.");
        setCsv(null);
        setDrafts(out);
        setFormat(kind);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that file.");
    } finally {
      setLoading(false);
    }
  };

  const remap = (field: CsvField, column: string) => {
    if (!csv) return;
    const mapping = { ...csv.mapping, [field]: column || null };
    setCsv({ ...csv, mapping });
    setDrafts(parseCsvRows(csv.rows, mapping));
  };

  const save = async () => {
    if (!capped.length) return;
    setSaving(true);
    try {
      const n = await bulkInsert(capped, SOURCE[format]);
      trackFeature("journal", "import_completed", { format, count: n });
      toast({ title: `Imported ${n} ${n === 1 ? "entry" : "entries"}` });
      setOpen(false);
      reset();
    } catch (e) {
      const inserted = e instanceof PartialInsertError ? e.inserted : 0;
      if (inserted > 0) {
        // Drop what is already saved so pressing Import again can't create duplicates.
        setDrafts((d) => (d ?? []).slice(inserted));
        toast({
          title: `Imported ${inserted}, ${capped.length - inserted} left`,
          description: "Check your connection and press Import to continue.",
          variant: "destructive",
        });
      } else {
        toast({ title: "Import failed", description: "Nothing was saved. Check your connection and try again.", variant: "destructive" });
      }
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" onClick={() => setFromHelper(false)}>
          <Upload className="mr-1.5 h-4 w-4" aria-hidden />
          Import
        </Button>
      </DialogTrigger>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" onClick={() => setFromHelper(true)}>
          <Sparkles className="mr-1.5 h-4 w-4" aria-hidden />
          Format with ChatGPT
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import journal entries</DialogTitle>
          <DialogDescription>
            Paste text or upload a .txt, .md, .docx or .csv file (a text export from Notion or Google Docs works). A line with a
            date starts a new entry. The easiest form is 2025-03-14, and 3/14/2025 or March 14, 2025 work too.
          </DialogDescription>
        </DialogHeader>

        {!drafts ? (
          <div className="space-y-3">
            <LlmPromptHelper
              prompt={JOURNAL_IMPORT_PROMPT}
              then="Paste what it gives you in the box below and press Preview."
              feature="journal"
              focusCopy={fromHelper}
            />
            <div>
              <Label htmlFor="journal-import-text" className="mb-1 block text-sm">
                Step 2: Paste text
              </Label>
              <Textarea
                id="journal-import-text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={7}
                placeholder={"## 2025-03-14\nShadowed in the ER...\n\n## 2025-03-21\nHelped transport a patient..."}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" onClick={previewPaste} disabled={!text.trim() || loading}>
                Preview
              </Button>
              <span className="text-meta text-muted-foreground">or</span>
              <input
                ref={fileRef}
                id="journal-import-file"
                type="file"
                accept=".txt,.md,.markdown,.docx,.csv"
                className="sr-only"
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={loading}>
                {loading ? "Reading file..." : "Choose a file"}
              </Button>
              <label htmlFor="journal-import-file" className="sr-only">
                Upload a .txt, .md, .docx or .csv file
              </label>
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm">
              <strong className="tabular-nums">{capped.length}</strong> {capped.length === 1 ? "entry" : "entries"} found
              {fileName ? <> in <span className="text-muted-foreground">{fileName}</span></> : null}. Entries without a date
              use today.
              {overCap && (
                <span className="text-destructive">
                  {" "}
                  Only the first {MAX_IMPORT_ENTRIES} will be imported ({drafts.length} found).
                </span>
              )}
            </p>

            {csv && (
              <fieldset className="grid grid-cols-2 gap-2 rounded-md border border-border p-2 sm:grid-cols-3">
                <legend className="px-1 text-meta text-muted-foreground">Column mapping</legend>
                {(Object.keys(FIELD_LABELS) as CsvField[]).map((field) => (
                  <label key={field} className="text-meta">
                    <span className="mb-0.5 block text-muted-foreground">{FIELD_LABELS[field]}</span>
                    <select
                      value={csv.mapping[field] ?? ""}
                      onChange={(e) => remap(field, e.target.value)}
                      className="h-8 w-full rounded-md border border-border-strong bg-surface px-2 text-sm"
                    >
                      <option value="">(none)</option>
                      {csv.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </fieldset>
            )}

            <div className="max-h-72 overflow-auto rounded-md border border-border">
              <table className="w-full text-left text-meta">
                <caption className="sr-only">Entries that will be imported</caption>
                <thead className="sticky top-0 bg-surface-sunken text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-2 py-1.5 font-medium">Date</th>
                    <th scope="col" className="px-2 py-1.5 font-medium">Title</th>
                    <th scope="col" className="px-2 py-1.5 font-medium">Entry</th>
                    <th scope="col" className="hidden px-2 py-1.5 font-medium sm:table-cell">Site</th>
                    <th scope="col" className="hidden px-2 py-1.5 font-medium sm:table-cell">Hrs</th>
                    <th scope="col" className="hidden px-2 py-1.5 font-medium md:table-cell">Tags</th>
                    <th scope="col" className="w-8 px-1 py-1.5"><span className="sr-only">Remove</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {capped.map((d, i) => (
                    <tr key={i} className="align-top">
                      <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">{formatDisplayDate(d.entry_date)}</td>
                      <td className="max-w-[10rem] truncate px-2 py-1.5">{d.title}</td>
                      <td className="max-w-[16rem] truncate px-2 py-1.5 text-muted-foreground">{d.body.replace(/\s+/g, " ")}</td>
                      <td className="hidden max-w-[8rem] truncate px-2 py-1.5 sm:table-cell">{d.experience_label}</td>
                      <td className="hidden px-2 py-1.5 tabular-nums sm:table-cell">{d.hours ?? ""}</td>
                      <td className="hidden max-w-[8rem] truncate px-2 py-1.5 md:table-cell">{d.tags.join(", ")}</td>
                      <td className="px-1 py-1">
                        <button
                          type="button"
                          className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                          aria-label={`Remove entry ${i + 1} from the import`}
                          onClick={() => setDrafts((cur) => (cur ?? []).filter((_, j) => j !== i))}
                        >
                          <X className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {csv && !csv.mapping.body && !csv.mapping.title && (
              <p role="alert" className="text-sm text-destructive">
                Choose which column holds the entry text.
              </p>
            )}
          </div>
        )}

        {drafts && (
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={reset} disabled={saving}>
              Back
            </Button>
            <Button type="button" size="sm" onClick={() => void save()} disabled={saving || !capped.length}>
              {saving ? "Importing..." : `Import ${capped.length} ${capped.length === 1 ? "entry" : "entries"}`}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
