/** Read an uploaded file into text for import. .docx goes through mammoth (lazy). */
export type ImportKind = "text" | "docx" | "csv";

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;

export function kindFromFilename(name: string): ImportKind | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (["txt", "md", "markdown"].includes(ext)) return "text";
  if (ext === "docx") return "docx";
  if (ext === "csv") return "csv";
  return null;
}

export async function readFileText(file: File, kind: ImportKind): Promise<string> {
  if (file.size > MAX_IMPORT_FILE_BYTES) throw new Error("That file is over 5 MB.");
  if (kind === "docx") {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return result.value;
  }
  return file.text();
}
