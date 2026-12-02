/**
 * Spreadsheet-safe CSV cells for exports that contain text typed by other people (waitlist sign-ups,
 * free-text answers, student fields). A cell that starts with = + - @ tab or CR is read as a formula by
 * Excel and Sheets, so it gets a leading apostrophe. Shared by every hand-built export.
 */
export function neutralizeFormula(value: unknown): string {
  const s = value == null ? "" : String(value);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

/** Neutralize, then quote (always) and escape quotes. */
export function csvQuote(value: unknown): string {
  return `"${neutralizeFormula(value).replace(/"/g, '""')}"`;
}

/** Neutralize, then quote only when needed. */
export function csvField(value: unknown): string {
  const s = neutralizeFormula(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
