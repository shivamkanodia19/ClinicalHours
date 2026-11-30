/**
 * Build-time env loading for scripts. process.env wins; .env files fill gaps.
 * Never logs values.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const FILES = [".env", ".env.local", ".env.production", ".env.production.local"];

export function loadEnv(root: string): Record<string, string | undefined> {
  const fromFiles: Record<string, string> = {};
  for (const f of FILES) {
    const p = resolve(root, f);
    if (!existsSync(p)) continue;
    try {
      for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
        const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
        if (!m) continue;
        let v = m[2].trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
        fromFiles[m[1]] = v;
      }
    } catch {
      /* ignore unreadable env file */
    }
  }
  return { ...fromFiles, ...process.env };
}

export function isPlaceholder(v: string | undefined): boolean {
  return !v || /your-|example|placeholder|xxx/i.test(v);
}
