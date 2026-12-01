// Vercel Function: public, read-only, stateless MCP endpoint (rewritten from /mcp in vercel.json).
import { createDirectoryHandler } from "../mcp/directory-server/src/server.js";
import { repoFromEnv } from "../mcp/directory-server/src/env.js";

let handler: ((req: Request) => Promise<Response>) | undefined;
const get = () => (handler ??= createDirectoryHandler({ repo: () => repoFromEnv() }));

export const maxDuration = 15;
export const GET = (req: Request) => get()(req);
export const POST = (req: Request) => get()(req);
export const DELETE = (req: Request) => get()(req);
export const OPTIONS = (req: Request) => get()(req);
