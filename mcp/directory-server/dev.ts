// Local dev server: serves the same handler as api/mcp.ts on http://localhost:3333/mcp.
//   npm run mcp:dev            (reads SUPABASE_URL/SUPABASE_ANON_KEY or the VITE_ names from .env.local)
import { createServer, type IncomingMessage, type Server } from "node:http";
import { Readable } from "node:stream";
import { createDirectoryHandler } from "./src/server.js";
import { repoFromEnv } from "./src/env.js";

const MAX_BODY = 1_000_000;

export function toRequest(req: IncomingMessage, origin: string, body: Buffer | undefined): Request {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
  return new Request(new URL(req.url ?? "/", origin), { method: req.method, headers, body: body && body.length ? new Uint8Array(body) : undefined });
}

export function startDevServer(handler: (r: Request) => Promise<Response>, port = 3333, host = "127.0.0.1"): Promise<{ server: Server; url: string }> {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== "/mcp") { res.writeHead(404, { "content-type": "text/plain" }).end("Not found"); return; }
    const chunks: Buffer[] = []; let size = 0;
    for await (const c of req) { size += (c as Buffer).length; if (size > MAX_BODY) { res.writeHead(413).end(); return; } chunks.push(c as Buffer); }
    const r = await handler(toRequest(req, `http://${req.headers.host ?? "localhost"}`, Buffer.concat(chunks)));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    if (r.body) Readable.fromWeb(r.body as never).pipe(res); else res.end();
  });
  return new Promise((resolve) => server.listen(port, host, () => {
    const addr = server.address();
    const p = typeof addr === "object" && addr ? addr.port : port;
    resolve({ server, url: `http://${host}:${p}/mcp` });
  }));
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  try { process.loadEnvFile(new URL("../../.env.local", import.meta.url).pathname); } catch { /* optional */ }
  const handler = createDirectoryHandler({ repo: () => repoFromEnv() });
  const port = Number(process.env.PORT ?? 3333);
  startDevServer(handler, port).then(({ url }) => console.log(`ClinicalHours directory MCP listening on ${url}`));
}
