// @vitest-environment node
/**
 * Static guard over supabase/migrations. Replays create/drop policy statements in file order and fails when a
 * policy that survives to the end of the history would let a client role write with no condition:
 *   - INSERT/UPDATE/DELETE/ALL with `WITH CHECK (true)` or `USING (true)` on a table that is not allow-listed
 *   - a policy named like "Service role ..." that is not scoped `TO service_role` (it is open to everyone)
 * This is the class of bug behind the 2026-12 security review (token tables writable by anon).
 * It cannot see changes made outside migrations, so scripts/security-lint.sql checks the live catalog too.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = join(__dirname, "..", "supabase", "migrations");

/** Tables where an unconditional write policy is intended. Keep this list short and justified. */
const ALLOW_LISTED_TABLES = new Set<string>([
  // (none) Public sign-up style inserts must carry real column checks, see waitlist_submissions.
]);

interface Policy {
  table: string;
  name: string;
  cmd: string;
  roles: string;
  using: string | null;
  check: string | null;
  file: string;
}

function stripComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

/** Returns the balanced (...) group that starts at `from` (which must point at "("), plus the end index. */
function balanced(sql: string, from: number): { body: string; end: number } | null {
  if (sql[from] !== "(") return null;
  let depth = 0;
  for (let i = from; i < sql.length; i++) {
    if (sql[i] === "(") depth++;
    else if (sql[i] === ")") {
      depth--;
      if (depth === 0) return { body: sql.slice(from + 1, i), end: i + 1 };
    }
  }
  return null;
}

const norm = (t: string) => t.replace(/"/g, "").replace(/^public\./i, "").toLowerCase();

export function replayPolicies(files: Array<{ file: string; sql: string }>): Policy[] {
  const live = new Map<string, Policy>();
  for (const { file, sql: raw } of files) {
    const sql = stripComments(raw);
    // Statements are applied in textual order: DROP POLICY, DROP TABLE, CREATE POLICY.
    const re = /drop\s+policy\s+(?:if\s+exists\s+)?("[^"]+"|[\w]+)\s+on\s+([\w."]+)|drop\s+table\s+(?:if\s+exists\s+)?([\w."]+)|create\s+policy\s+("[^"]+"|[\w]+)\s+on\s+([\w."]+)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(sql))) {
      if (m[1]) {
        live.delete(`${norm(m[2])}|${m[1].replace(/"/g, "")}`);
        continue;
      }
      if (m[3]) {
        const t = norm(m[3]);
        for (const k of [...live.keys()]) if (k.startsWith(`${t}|`)) live.delete(k);
        continue;
      }
      const name = m[4].replace(/"/g, "");
      const table = norm(m[5]);
      const stmtEnd = sql.indexOf(";", m.index);
      const stmt = sql.slice(m.index, stmtEnd === -1 ? undefined : stmtEnd);
      const cmd = (/\bfor\s+(select|insert|update|delete|all)\b/i.exec(stmt)?.[1] ?? "all").toLowerCase();
      const roles = (/\bto\s+([\w",\s]+?)(?=\s+(?:using|with\s+check)\b|$)/i.exec(stmt)?.[1] ?? "public").replace(/\s+/g, "").toLowerCase();
      let using: string | null = null;
      let check: string | null = null;
      const u = /\busing\s*\(/i.exec(stmt);
      if (u) using = balanced(stmt, u.index + u[0].length - 1)?.body.trim() ?? null;
      const c = /\bwith\s+check\s*\(/i.exec(stmt);
      if (c) check = balanced(stmt, c.index + c[0].length - 1)?.body.trim() ?? null;
      live.set(`${table}|${name}`, { table, name, cmd, roles, using, check, file });
    }
  }
  return [...live.values()];
}

export function findViolations(policies: Policy[]): string[] {
  const out: string[] = [];
  for (const p of policies) {
    const isTrue = (e: string | null) => e !== null && /^\(?\s*true\s*\)?$/i.test(e);
    const writes = ["insert", "update", "delete", "all"].includes(p.cmd);
    const serviceOnly = p.roles === "service_role";
    if (writes && !serviceOnly && !ALLOW_LISTED_TABLES.has(p.table) && (isTrue(p.using) || isTrue(p.check))) {
      out.push(`${p.file}: "${p.name}" on ${p.table} (${p.cmd}) allows ${p.roles} writes with a constant-true condition`);
    }
    // A "Service role ..." policy is only safe when it is scoped TO service_role or its expression tests the role.
    const testsRole = /service_role/.test(`${p.using ?? ""} ${p.check ?? ""}`) || /^false$/i.test((p.using ?? "").trim());
    if (/service\s*role/i.test(p.name) && !/service_role/.test(p.roles) && !testsRole) {
      out.push(`${p.file}: "${p.name}" on ${p.table} is named for service_role but is granted to ${p.roles}`);
    }
  }
  return out;
}

function loadMigrations() {
  return readdirSync(DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((file) => ({ file, sql: readFileSync(join(DIR, file), "utf8") }));
}

describe("migration policy guard", () => {
  it("flags constant-true write policies and mis-scoped 'Service role' policies (self test)", () => {
    const bad = replayPolicies([
      {
        file: "x.sql",
        sql: `create policy "Service role can insert tokens" on public.t for insert with check (true);
              create policy "Anyone writes" on public.u for all using (true);
              create policy "Svc ok" on public.v for all to service_role using (true) with check (true);
              create policy "Gone" on public.w for insert with check (true);
              drop policy "Gone" on public.w;
              create policy "Public read" on public.r for select using (true);`,
      },
    ]);
    const v = findViolations(bad);
    expect(v.some((s) => s.includes("Service role can insert tokens"))).toBe(true);
    expect(v.some((s) => s.includes('"Anyone writes"'))).toBe(true);
    expect(v.some((s) => s.includes("Svc ok"))).toBe(false);
    expect(v.some((s) => s.includes('"Gone"'))).toBe(false);
    expect(v.some((s) => s.includes("Public read"))).toBe(false);
  });

  it("no surviving policy in supabase/migrations is open to everyone for writes", () => {
    const violations = findViolations(replayPolicies(loadMigrations()));
    expect(violations, violations.join("\n")).toEqual([]);
  });
});
