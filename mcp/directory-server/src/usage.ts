// Lasting usage record: one small insert per successful tool call via the public log_mcp_tool_call RPC (anon key, like repo.ts).
// Fire-and-forget: short timeout, every error swallowed. Fields match Privacy page section 2.6; no IP, no user id.
import type { CallEvent } from "./server.js";

export interface UsageLoggerConfig { url: string; anonKey: string; timeoutMs?: number; fetchImpl?: typeof fetch }

/** Only state, type, status and city leave the process; type and status are the tool's categories and statuses. */
export function usageFilters(f: Record<string, unknown> | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const pick = (key: string, v: unknown) => { if (v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0)) out[key] = v; };
  pick("state", f?.state); pick("city", f?.city); pick("type", f?.categories); pick("status", f?.statuses);
  return out;
}

/** The client's own name when it sent one; otherwise the guess from its User-Agent (stateless calls carry no clientInfo). */
export function clientLabel(e: Pick<CallEvent, "client_name" | "medium">): string | null {
  if (e.client_name) return e.client_name;
  return e.medium && e.medium !== "other" ? `${e.medium} (user-agent)` : null;
}

export function createUsageLogger(cfg: UsageLoggerConfig): (e: CallEvent) => Promise<void> {
  const base = cfg.url.replace(/\/+$/, "");
  const doFetch = cfg.fetchImpl ?? fetch;
  return async (e) => {
    if (!e.ok) return;
    try {
      await doFetch(`${base}/rest/v1/rpc/log_mcp_tool_call`, {
        method: "POST",
        headers: { "content-type": "application/json", apikey: cfg.anonKey, authorization: `Bearer ${cfg.anonKey}` },
        body: JSON.stringify({
          p_tool: e.tool, p_client_name: clientLabel(e), p_client_version: e.client_version ?? null,
          p_filters: usageFilters(e.filters), p_query_prefix: e.query ? e.query.slice(0, 80) : null,
          p_result_count: e.result_count, p_duration_ms: Math.max(0, Math.round(e.duration_ms)),
        }),
        signal: AbortSignal.timeout(cfg.timeoutMs ?? 2500),
      });
    } catch { /* logging must never affect a tool call */ }
  };
}
