/** .docx export (Google Docs / Word). The docx library is imported lazily. */
import { formatDisplayDate } from "./dates";
import type { ExportableEntry } from "./types";

export async function toDocxBlob(entries: ExportableEntry[]): Promise<Blob> {
  const { Document, Packer, Paragraph, HeadingLevel, TextRun } = await import("docx");
  const sorted = [...entries].sort((a, b) => a.entry_date.localeCompare(b.entry_date));

  const children: InstanceType<typeof Paragraph>[] = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun("Clinical journal")] }),
  ];
  for (const e of sorted) {
    const title = e.title?.trim();
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240 },
        children: [new TextRun(`${formatDisplayDate(e.entry_date)}${title ? ` - ${title}` : ""}`)],
      }),
    );
    const meta: string[] = [];
    if (e.experience_label) meta.push(e.experience_label);
    if (e.hours != null) meta.push(`${e.hours} hours`);
    if (e.tags.length) meta.push(e.tags.join(", "));
    if (e.is_most_meaningful) meta.push("Most Meaningful");
    if (meta.length) {
      children.push(new Paragraph({ children: [new TextRun({ text: meta.join(" | "), italics: true, color: "666666" })] }));
    }
    for (const para of e.body.trim().split(/\n{2,}/)) {
      const lines = para.split("\n");
      children.push(
        new Paragraph({
          spacing: { after: 120 },
          children: lines.map((line, i) => new TextRun({ text: line, break: i > 0 ? 1 : 0 })),
        }),
      );
    }
  }
  const doc = new Document({ sections: [{ children }] });
  return Packer.toBlob(doc);
}
