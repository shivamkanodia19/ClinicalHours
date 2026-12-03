// Vercel Function: public, read-only, stateless MCP endpoint (rewritten from /mcp in vercel.json).
import { createDirectoryHandler } from "../mcp/directory-server/src/server.js";
import { repoFromEnv, usageLoggerFromEnv } from "../mcp/directory-server/src/env.js";

type RequestContext = { get?: () => { waitUntil?: (p: Promise<unknown>) => void } | undefined };
// Keeps the usage insert alive after the response is sent (the mechanism behind @vercel/functions waitUntil); a no-op elsewhere.
const waitUntil = (p: Promise<unknown>) => {
  const ctx = (globalThis as Record<symbol, RequestContext | undefined>)[Symbol.for("@vercel/request-context")];
  ctx?.get?.()?.waitUntil?.(p);
};

let handler: ((req: Request) => Promise<Response>) | undefined;
const get = () => (handler ??= createDirectoryHandler({ repo: () => repoFromEnv(), onCall: usageLoggerFromEnv(), waitUntil }));

export const maxDuration = 15;
export const GET = (req: Request) => get()(req);
export const POST = (req: Request) => get()(req);
export const DELETE = (req: Request) => get()(req);
export const OPTIONS = (req: Request) => get()(req);
