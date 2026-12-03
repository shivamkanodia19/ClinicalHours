/**
 * Pure parse of the account-gate switch (no import.meta, so tests and scripts can share it).
 *   intent  an account is asked for at the moments of intent (application link, save, load more, 4th map card...). Default.
 *   off     none of the new gates, nudges or bars. (Save, reminder, review and Q&A still need an account: they cannot work without one.)
 */
export type AccountWallMode = "off" | "intent";

export function parseWallMode(raw: unknown, fallback: AccountWallMode = "intent"): AccountWallMode {
  const v = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return v === "off" || v === "intent" ? v : fallback;
}
