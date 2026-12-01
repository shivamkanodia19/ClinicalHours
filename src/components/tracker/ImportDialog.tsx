import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { parseImport, type ImportResult } from "@/lib/tracker/csv";
import { formatShortDate } from "@/lib/tracker/rows";
import { useToast } from "@/hooks/use-toast";

const MAX_ROWS = 500;
const MAX_BYTES = 1_000_000;

export function ImportButton({ onImport }: { onImport: (rows: ImportResult["rows"]) => Promise<number> }) {
  const input = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      toast({ title: "That file is too large (1 MB max)", variant: "destructive" });
      return;
    }
    const r = parseImport(await file.text());
    if (r.missingSiteColumn) {
      toast({ title: "Couldn't find a Site column", description: "Add a header row with Site, Role, Status, Applied, Deadline, Follow-up, Contact, Hours, Notes.", variant: "destructive" });
      return;
    }
    if (r.rows.length === 0) {
      toast({ title: "No rows to import", variant: "destructive" });
      return;
    }
    setResult({ ...r, rows: r.rows.slice(0, MAX_ROWS), skipped: r.skipped + Math.max(0, r.rows.length - MAX_ROWS) });
  };

  const confirm = async () => {
    if (!result) return;
    setBusy(true);
    const n = await onImport(result.rows);
    setBusy(false);
    if (n > 0) {
      toast({ title: `Imported ${n} ${n === 1 ? "row" : "rows"}` });
      setResult(null);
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
      <Button size="sm" variant="ghost" onClick={() => input.current?.click()}>
        <Upload className="mr-1 h-3.5 w-3.5" aria-hidden />
        Import CSV
      </Button>
      <Dialog open={!!result} onOpenChange={(o) => !o && !busy && setResult(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Import {result?.rows.length} rows?</DialogTitle>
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
                  <th className="px-2 py-1.5 text-right">Hours</th>
                </tr>
              </thead>
              <tbody>
                {result?.rows.slice(0, 8).map((r, i) => (
                  <tr key={i} className="border-t border-border">
                    <td className="px-2 py-1">{r.organization_name}</td>
                    <td className="px-2 py-1">{r.role_title ?? ""}</td>
                    <td className="px-2 py-1">{r.status}</td>
                    <td className="px-2 py-1 tabular-nums">{formatShortDate(r.applied_on)}</td>
                    <td className="px-2 py-1 tabular-nums">{formatShortDate(r.deadline)}</td>
                    <td className="px-2 py-1 text-right tabular-nums">{r.hours ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {result && result.rows.length > 8 && <p className="border-t border-border px-2 py-1.5 text-meta text-muted-foreground">and {result.rows.length - 8} more</p>}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setResult(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={confirm} disabled={busy}>
              {busy ? "Importing..." : `Import ${result?.rows.length} rows`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
