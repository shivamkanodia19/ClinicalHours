// Environment: SUPABASE_URL + SUPABASE_ANON_KEY (the public anon key; there is NO service-role key
// anywhere in this server). Falls back to the SPA's VITE_ names so no new Vercel env is required.
import { createSupabaseRepo, DirectoryError, type Repo } from "./repo.js";

export function repoFromEnv(env: Record<string, string | undefined> = process.env): Repo {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    const unavailable = async (): Promise<never> => { throw new DirectoryError("unavailable", "The directory is temporarily unavailable. Try again in a moment."); };
    return { search: unavailable, getOpportunity: unavailable, upcoming: unavailable, stats: unavailable };
  }
  return createSupabaseRepo({ url, anonKey: key });
}
