// Side-effect module: import it FIRST. Loads ../../.env.local into process.env without overriding real env vars,
// so CRAWLER_CONTACT (read by types.ts at import time) works for local runs. Values are never logged.
import { readFileSync } from "node:fs";

export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    if (line.trimStart().startsWith("#")) continue;
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return out;
}

export function loadEnvLocal(path = new URL("../../.env.local", import.meta.url).pathname): void {
  let text: string;
  try { text = readFileSync(path, "utf8"); } catch { return; }          // no .env.local (CI): nothing to do
  for (const [k, v] of Object.entries(parseEnvFile(text))) if (process.env[k] === undefined) process.env[k] = v;
}

loadEnvLocal();
