# MCP usage logs

The MCP endpoint (`api/mcp.ts`) writes one JSON line to stdout for every tool call. Vercel keeps stdout in runtime logs, so no new credentials, tables or services are involved.

## Fields

| Field | Meaning |
|---|---|
| `event` | Always `mcp_tool_call`. Filter on this. |
| `tool` | `search_opportunities`, `get_opportunity`, `list_upcoming_openings` or `get_directory_stats`. |
| `filters` | Normalized arguments without the free-text query (state upper-cased, city lower-cased, arrays sorted, offset). Null and missing values are dropped. |
| `query` | Free-text query, cut to 80 characters. Omitted when not used. |
| `result_count` | Rows returned on this page. `null` on errors. |
| `zero_results` | `true` when the call succeeded with no rows. |
| `latency_ms` | Time spent in the tool, including the database call on a cache miss. |
| `cache_hit` | Served from the 10-minute in-memory cache. |
| `client_name`, `client_version` | From the MCP client info, when the client sends it. Otherwise `null`. |
| `medium` | `claude`, `chatgpt` or `other`, inferred from the client name and user agent. |
| `error_code` | `null` on success, otherwise `validation`, `not_found`, `unavailable`, `kill_switch` or `internal`. |

Never logged: IP addresses, headers, cookies, authorization values, user identifiers. Input rejected by the tool schema before the handler runs (for example a 4-digit ZIP) is not logged.

Set `MCP_LOG=off` to silence the logger. The code that builds the line is `mcp/directory-server/src/log.ts`.

## Querying

Dashboard: Vercel project, Logs, filter Source to Functions, search `mcp_tool_call`. Add a second term to narrow it, for example `"zero_results":true`, `"tool":"search_opportunities"` or `"error_code":"unavailable"`.

CLI (the logged-in owner session, last hour, JSON output):

```sh
vercel logs --environment production --since 1h --json | grep mcp_tool_call
```

From an agent with the Vercel connector, `get_runtime_logs` with the same search text returns the same lines.

Useful questions:

- Searches that found nothing: search for `"zero_results":true`, then read `filters` and `query` to see what people asked for that the directory lacks (usually a state or city with no coverage).
- Which assistants call us: group by `client_name`.
- Slow calls: look for `latency_ms` above 1000 with `"cache_hit":false`.
- Errors: `"error_code":"unavailable"` means the database call failed.
