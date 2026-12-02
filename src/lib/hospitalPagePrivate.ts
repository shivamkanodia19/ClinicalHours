import { supabase } from "@/integrations/supabase/client";

/**
 * Private clinic-page fields (admin email, connected Gmail address). They are not selectable from
 * `hospital_pages` by client roles; this SECURITY DEFINER RPC returns them only for pages the caller
 * owns (or for platform admins).
 */
export interface HospitalPagePrivate {
  admin_email: string | null;
  gmail_email: string | null;
  gmail_connected_at: string | null;
}

type RpcClient = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: Array<{ id: string } & HospitalPagePrivate> | null; error: { message: string } | null }>;
};

export async function fetchHospitalPagePrivate(ids: string[]): Promise<Map<string, HospitalPagePrivate>> {
  const out = new Map<string, HospitalPagePrivate>();
  if (ids.length === 0) return out;
  const { data, error } = await (supabase as unknown as RpcClient).rpc("hospital_pages_private", { p_ids: ids });
  if (error || !data) return out;
  for (const row of data) {
    out.set(row.id, {
      admin_email: row.admin_email ?? null,
      gmail_email: row.gmail_email ?? null,
      gmail_connected_at: row.gmail_connected_at ?? null,
    });
  }
  return out;
}
