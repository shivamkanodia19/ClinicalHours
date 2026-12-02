# MCP spec 2026-07-28 review

Reviewed 2026-12-02 against the 2026-07-28 revision of the Model Context Protocol, for `mcp/directory-server` (served at `https://www.clinicalhours.org/mcp`, registry name `org.clinicalhours/directory`).

Bottom line: the server already runs on `@modelcontextprotocol/server` 2.4.0 + `mcp-handler` 2.4.0, which implement 2026-07-28 and a stateless 2025-era fallback on the same endpoint. The live endpoint was already conformant on the wire. Two small gaps were fixed.

## Pages read

All fetched with WebFetch on 2026-12-02; all reachable.

- Intro: https://modelcontextprotocol.io/docs/2026-07-28/getting-started/intro
- Index of pages: https://modelcontextprotocol.io/llms.txt
- Key changes: https://modelcontextprotocol.io/specification/2026-07-28/changelog.md
- Versioning and compatibility (replaces the lifecycle page): https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning.md
- Base protocol, `_meta`, error codes, `$ref` rules: https://modelcontextprotocol.io/specification/2026-07-28/basic/index.md
- Streamable HTTP: https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http.md
- Discovery: https://modelcontextprotocol.io/specification/2026-07-28/server/discover.md
- Tools: https://modelcontextprotocol.io/specification/2026-07-28/server/tools.md
- Caching: https://modelcontextprotocol.io/specification/2026-07-28/server/utilities/caching.md
- Resources: https://modelcontextprotocol.io/specification/2026-07-28/server/resources.md
- Prompts: https://modelcontextprotocol.io/specification/2026-07-28/server/prompts.md
- Authorization: https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/index.md
- Security best practices: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md
- Registry, remote servers: https://modelcontextprotocol.io/registry/remote-servers.md
- Registry, quickstart: https://modelcontextprotocol.io/registry/quickstart.md

Not read in full (not relevant to a read-only tools server): MRTR, subscriptions, cancellation, progress, pagination, completion, logging, sampling, elicitation, roots, stdio, tasks extension.

## What the revision changed that touches us

1. No `initialize` handshake and no `Mcp-Session-Id`. Every request carries `io.modelcontextprotocol/protocolVersion` and `clientCapabilities` (and, optionally, `clientInfo`) in `_meta`. Bad version: 400 with `UnsupportedProtocolVersionError` (-32022, `data.supported`).
2. `server/discover` is mandatory.
3. HTTP: POST only. GET stream, DELETE, `Last-Event-ID` removed; old-client GET/DELETE should get 405. `MCP-Protocol-Version`, `Mcp-Method`, and (for tools/call etc.) `Mcp-Name` headers are required and must match the body (400, -32020 `HeaderMismatch`).
4. Every result carries `resultType` (`complete` or `input_required`). Servers SHOULD put `serverInfo` in result `_meta`.
5. `ttlMs` and `cacheScope` are required on `server/discover`, `tools/list`, `prompts/list`, `resources/*` results.
6. Error code allocation: -32020..-32099 reserved for the spec; implementations MUST NOT emit undefined codes there.
7. Tools: `tools/list` SHOULD be deterministic in order; `inputSchema`/`outputSchema` may be any JSON Schema 2020-12; `structuredContent` any JSON value (SHOULD also appear as serialized text). Optional `x-mcp-header` for mirroring parameters into headers.
8. Deprecated (no action for us): Roots, Sampling, Logging, HTTP+SSE transport, Dynamic Client Registration. Tasks moved to an extension. MRTR replaces server-to-client requests.
9. Registry: `server.json` schema in the docs is still `2025-12-11`; remote-only servers need `remotes` and no `packages`; description max 100 characters.

## Already satisfied (verified live, see the curl log below)

- Modern path: `server/discover`, `tools/list`, `tools/call` answer with `resultType: "complete"` and `serverInfo` in `_meta`.
- Version negotiation: `1900-01-01` gets 400 with -32022 and `data.supported: ["2026-07-28"]`. Header/body mismatch gets 400 with -32020. A legacy `initialize` carrying a modern version header is rejected with -32020 (acceptable per the compatibility matrix).
- Dual-era: `initialize` with 2025-11-25, 2025-06-18 and 2025-03-26 still works (stateless, no session id minted). `tools/list` with no version header still works. This is what Claude and ChatGPT clients on older SDKs send.
- Transport: POST only; GET (non-browser) and DELETE return 405 with `Allow: POST`; sessions never minted; SSE responses carry `X-Accel-Buffering: no`; JSON-RPC batches rejected with 400.
- Tools: all six have `title`, descriptions, input schemas, and annotations (`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`); the four directory tools have `outputSchema`; results include `structuredContent` plus a text block; tool failures are `isError: true` results, unknown tools are protocol errors; order is fixed (registration order).
- Pagination: `tools/list` has 6 entries, no cursor needed. Tool-level pagination (`cursor`/`next_cursor`) is our own, capped at 25 rows (about 60 KB max, pinned by the contract test).
- Resources, prompts, completion, subscriptions: not declared, so nothing required. Auth: optional per spec; the server is public and read-only.
- Security: input validation (zod), per-IP rate limit, kill switch, evidence/name text treated as data in the instructions, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store` on HTTP responses.
- `server.json`: current schema URL (`2025-12-11`), remote-only (`streamable-http`), description 92 characters (limit 100).
- SDK: `@modelcontextprotocol/server` 2.4.0 and `mcp-handler` 2.4.0 are the latest on npm. The legacy `@modelcontextprotocol/sdk` 1.32.2 (latest) is only a dev dependency, used by tests/tooling.

## Changed in this PR

1. `ttlMs` / `cacheScope` on `server/discover` and `tools/list`: were the SDK defaults (`0` / `private`, i.e. "always stale"). Now 1 hour / `public`, via `cacheHints` on the handler. The tool list changes only on deploy and is identical for every caller. 2025-era responses are unchanged (the SDK never emits these fields for them).
2. Rate-limit error code: the 429 body used JSON-RPC code `-32029`, inside the range the spec now reserves for itself. Changed to `429` (HTTP status mirrored as the code, outside the JSON-RPC server-error range as the spec recommends for implementation-defined codes). HTTP status and `Retry-After` header are unchanged.
3. Tests: `mcp/directory-server/test/spec-2026-07-28.test.ts` pins the modern path (discover, list, call, -32022, -32020, missing envelope, 405s, no session id), the three 2025 protocol versions, and the rate-limit code. Existing contract tests and fixtures needed no change (the RPC fixtures describe database shapes, not the wire envelope).

Results: `npm run mcp:test` 75 passed, 2 skipped (live-only); `npm run mcp:typecheck` clean. Root `vitest` not run (no shared code touched).

## Deliberately not changed

- Origin validation. The spec says a present, invalid `Origin` MUST get 403. The endpoint is public, unauthenticated, read-only, and meant to be called from browser-based clients (MCP Inspector, web connectors), so every origin is valid and `access-control-allow-origin: *` is intentional. DNS rebinding protects local servers and credentialed endpoints; neither applies. Revisit if auth is ever added.
- `x-mcp-header` parameter mirroring: optional for servers. No tool parameter is routing-relevant.
- Tool `icons`: optional. Server-level icon already exists in `serverInfo`.
- `outputSchema` for `search` and `fetch`: they follow ChatGPT's deep-research contract (a JSON string in the text block). Adding schemas gains little and risks strict-client validation mismatches.
- `listChanged: false`, no `subscriptions/listen`: the tool set is static.
- Removing 2025-era support: older Claude/ChatGPT connectors and SDKs still send `initialize`. Keep until traffic shows no legacy clients (the log lines carry client name and version).
- `server.json` changes: schema `2025-12-11` is still the one documented; no new fields needed. Version stays `1.0.0`.
- `-32603` for internal errors and `-32600` for batches: standard JSON-RPC codes, fine.

## Live probe (production, before this PR)

Run with the script `probe.sh` (kept out of the repo). Summary of answers from `https://www.clinicalhours.org/mcp`:

| Request | Answer |
|---|---|
| `server/discover` (2026-07-28 envelope) | 200 JSON, `supportedVersions: ["2026-07-28"]`, `resultType: complete`, `ttlMs: 0`, `cacheScope: private`, serverInfo in `_meta` |
| `tools/list` (modern) | 200 JSON, 6 tools with titles and annotations |
| `tools/call get_directory_stats` (modern, `Mcp-Name` set) | 200 JSON, text + `structuredContent`, `resultType: complete` |
| header `MCP-Protocol-Version: 1900-01-01` | 400, -32022, `data.supported: ["2026-07-28"]` |
| `Mcp-Name` not matching body | 400, -32020 |
| `initialize` with 2025-11-25 / 2025-06-18 / 1900-01-01 header | 200 SSE, protocolVersion 2025-11-25 / 2025-06-18 / 2025-11-25 |
| `initialize` carrying a 2026-07-28 header | 400, -32020 |
| `tools/list` with no version header | 200 SSE |
| GET `text/event-stream`, DELETE | 405, `Allow: POST` |
| `Origin: https://evil.example` | 200, `ACAO: *` (intentional, see above) |
| JSON-RPC batch | 400, -32600 |

After deploy, re-run the same calls: `ttlMs` should read 3600000 and `cacheScope` public on discover and tools/list, and a rate-limited response should carry code 429.

## Owner steps

1. Review and merge, then let Vercel deploy. Re-probe with the calls above. Nothing was deployed or published from this branch.
2. Registry: no `server.json` change is required, so no republish is needed for this PR. If you ever bump `server.json` (for example a description edit), publish with `mcp-publisher login dns` (or http) for the `org.clinicalhours` namespace and `mcp-publisher publish`; the registry does not verify that the remote URL is on your domain.
3. Client re-connection: not needed. Claude and ChatGPT connectors that still use `initialize` keep working; clients that speak 2026-07-28 are served on the modern path. If a connector shows a stale tool list after a deploy, remove and re-add the connector (the 1 hour `ttlMs` only matters to clients that honour it).
4. WAF rate limit: the in-process limiter (120 requests per minute per IP) is per function instance and resets on cold start, so it is a courtesy limit, not a guarantee. Add a Vercel WAF rate-limit rule on path `/mcp` (suggestion: 120 requests per minute per IP, then a 429 or challenge-free deny) so abuse is stopped at the edge. The spec asks servers to rate limit tool invocations.
5. Optional later: watch the `medium` and `client_version` fields in the call logs; when no 2025-era clients remain, consider `legacy: 'reject'`-style modern-only serving.
