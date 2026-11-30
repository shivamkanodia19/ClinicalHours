// DISABLED 2026-12-01 (security). The previous version read every table, including
// student PII, with the service-role key behind a single shared bearer token.
// The public, read-only directory MCP lives at https://www.clinicalhours.org/mcp
// (see spec/SPEC-directory-mcp.md). The old code is in git history if ever needed
// for internal tooling; do not restore it as a public endpoint.
Deno.serve(() =>
  new Response(
    JSON.stringify({ error: "gone", message: "This endpoint has been retired." }),
    { status: 410, headers: { "content-type": "application/json" } },
  )
);
