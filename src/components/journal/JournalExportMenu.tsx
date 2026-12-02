import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { trackFeature } from "@/lib/tracking";
import { downloadBlob, downloadText } from "@/lib/journal/download";
import { toAmcasText, toCsv, toMarkdown, toPrintHtml } from "@/lib/journal/export";
import { usePath } from "@/components/profile/usePath";
import { applicationSystem } from "@/lib/path";
import type { JournalEntry } from "@/lib/journal/types";

type Format = "csv" | "markdown" | "docx" | "amcas" | "print";

/** Export menu: CSV, Markdown, .docx, AMCAS text (clipboard) and Print/PDF. */
export function JournalExportMenu({ entries }: { entries: JournalEntry[] }) {
  const { toast } = useToast();
  const appName = applicationSystem(usePath()).name;
  const [busy, setBusy] = useState(false);
  const stamp = new Date().toISOString().slice(0, 10);
  const count = entries.length;

  const run = async (format: Format) => {
    if (!count) return;
    setBusy(true);
    try {
      if (format === "csv") downloadText(toCsv(entries), `clinical-journal-${stamp}.csv`, "text/csv");
      else if (format === "markdown") downloadText(toMarkdown(entries), `clinical-journal-${stamp}.md`, "text/markdown");
      else if (format === "docx") {
        const { toDocxBlob } = await import("@/lib/journal/docxExport");
        downloadBlob(await toDocxBlob(entries), `clinical-journal-${stamp}.docx`);
      } else if (format === "amcas") {
        await navigator.clipboard.writeText(toAmcasText(entries));
        toast({
          title: `Copied for ${appName}`,
          description: "Grouped by site and trimmed to 700 characters (1,325 for Most Meaningful). Check the current character limit for your application before pasting.",
        });
      } else {
        const w = window.open("", "_blank");
        if (!w) {
          toast({ title: "Pop-up blocked", description: "Allow pop-ups for this site to print.", variant: "destructive" });
          return;
        }
        w.document.open();
        w.document.write(toPrintHtml(entries));
        w.document.close();
        w.focus();
        w.print();
      }
      trackFeature("journal", "export", { format, count });
    } catch {
      toast({ title: "Export failed", description: "Try again, or pick another format.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={!count || busy}>
          <Download className="mr-1.5 h-4 w-4" aria-hidden />
          Export
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="text-meta font-normal text-muted-foreground">{count} entries</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => void run("csv")}>CSV (Google Sheets, Excel)</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void run("markdown")}>Markdown (Notion, Obsidian)</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void run("docx")}>Word (.docx, Google Docs)</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void run("amcas")}>Copy for {appName}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void run("print")}>Print or save as PDF</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
