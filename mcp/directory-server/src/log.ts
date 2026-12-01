// One structured JSON line per tool call, written to stdout so Vercel runtime logs capture it.
// No IPs, no user identifiers, no request headers. The free-text query is capped at 80 characters.
import type { CallEvent } from "./server.js";

export const LOG_EVENT = "mcp_tool_call";

export function callLogLine(e: CallEvent): string {
  const zero = e.ok && e.result_count === 0;
  const filters = e.filters
    ? Object.fromEntries(Object.entries(e.filters).filter(([, v]) => v !== undefined && v !== null))
    : undefined;
  return JSON.stringify({
    event: LOG_EVENT,
    tool: e.tool,
    filters,
    query: e.query ? e.query.slice(0, 80) : undefined,
    result_count: e.result_count,
    zero_results: zero,
    latency_ms: Math.max(0, Math.round(e.duration_ms)),
    cache_hit: e.cache_hit,
    client_name: e.client_name,
    client_version: e.client_version ?? null,
    medium: e.medium,
    error_code: e.ok ? null : (e.error_kind ?? "internal"),
  });
}
