// Vercel Function: public calendar feeds of application openings (rewritten from /calendar.ics in vercel.json).
import { createCalendarHandler } from "../mcp/directory-server/src/calendar.js";
import { repoFromEnv } from "../mcp/directory-server/src/env.js";

let handler: ((req: Request) => Promise<Response>) | undefined;
const get = () => (handler ??= createCalendarHandler({ repo: () => repoFromEnv() }));

export const maxDuration = 15;
export const GET = (req: Request) => get()(req);
export const HEAD = (req: Request) => get()(req);
