/** Browser file download helper. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadText(text: string, filename: string, mime: string): void {
  // BOM so Excel reads UTF-8 CSV correctly.
  const prefix = mime.startsWith("text/csv") ? "﻿" : "";
  downloadBlob(new Blob([prefix + text], { type: `${mime};charset=utf-8` }), filename);
}
