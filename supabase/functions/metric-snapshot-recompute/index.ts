import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { validateOrigin, getCorsHeaders, checkAdminRole } from "../_shared/auth.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

// Recomputes a metric snapshot for a given metric_definition.
// body: { metric_id: string } or {} to recompute all active metrics.

// All counts use head/count queries or server-side RPCs, so nothing is capped
// by PostgREST's 1000-row limit. Student metrics exclude internal accounts and
// bot/internal traffic (analytics_students / get_student_overview, migration
// 20261130000001_analytics_v2.sql).
const METRIC_QUERIES: Record<string, (sb: SupabaseClient) => Promise<number>> = {
  total_students: async (sb) => {
    const { count, error } = await sb.from("analytics_students").select("id", { count: "exact", head: true });
    if (error) throw new Error(error.message);
    return count ?? 0;
  },
  active_students_7d: async (sb) => {
    const until = new Date();
    const since = new Date(until.getTime() - 7 * 24 * 60 * 60 * 1000);
    const { data, error } = await sb.rpc("get_student_overview", {
      p_since: since.toISOString(),
      p_until: until.toISOString(),
    });
    if (error) throw new Error(error.message);
    return Number((data as { active_students?: number } | null)?.active_students ?? 0);
  },
  total_guest_sessions: async (sb) => {
    const { count, error } = await sb.from("guest_sessions").select("id", { count: "exact", head: true });
    if (error) throw new Error(error.message);
    return count ?? 0;
  },
  pending_hospital_approvals: async (sb) => {
    // Column is account_status (there is no `status` column on hospital_accounts).
    const { count, error } = await sb
      .from("hospital_accounts")
      .select("id", { count: "exact", head: true })
      .eq("account_status", "pending");
    if (error) throw new Error(error.message);
    return count ?? 0;
  },
  total_opportunities: async (sb) => {
    // opportunities has no is_active column; count every listing.
    const { count, error } = await sb.from("opportunities").select("id", { count: "exact", head: true });
    if (error) throw new Error(error.message);
    return count ?? 0;
  },
  clinic_leads_in_pipeline: async (sb) => {
    const { count, error } = await sb
      .from("clinic_leads")
      .select("id", { count: "exact", head: true })
      .not("pipeline_stage", "in", "(live,lost)");
    if (error) throw new Error(error.message);
    return count ?? 0;
  },
  open_approvals: async (sb) => {
    const { count, error } = await sb.from("approval_tasks").select("id", { count: "exact", head: true }).eq("status", "pending");
    if (error) throw new Error(error.message);
    return count ?? 0;
  },
  pending_agent_tasks: async (sb) => {
    const { count, error } = await sb
      .from("agent_tasks")
      .select("id", { count: "exact", head: true })
      .in("status", ["queued", "running", "awaiting_approval"]);
    if (error) throw new Error(error.message);
    return count ?? 0;
  },
};

const handler = async (req: Request): Promise<Response> => {
  const origin = req.headers.get("origin");
  const corsHeaders = getCorsHeaders(origin);

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const originValidation = validateOrigin(req);
  if (!originValidation.valid) {
    return new Response(JSON.stringify({ error: "Forbidden origin" }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const authHeader = req.headers.get("Authorization");
  const adminCheck = await checkAdminRole(authHeader, supabase);
  if (!adminCheck.isAdmin) {
    return new Response(JSON.stringify({ error: "Forbidden" }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let body: { metric_id?: string } = {};
  try { body = await req.json(); } catch { /* empty body is fine */ }

  const { metric_id } = body;

  // Fetch metric definition(s)
  let query = supabase.from("metric_definitions").select("*").eq("is_active", true);
  if (metric_id) query = query.eq("id", metric_id);

  const { data: defs, error: defErr } = await query;
  if (defErr) {
    return new Response(JSON.stringify({ error: defErr.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const results: Array<{ name: string; value: number | null; error?: string }> = [];

  for (const def of (defs ?? [])) {
    const queryFn = METRIC_QUERIES[def.name];
    if (!queryFn) {
      results.push({ name: def.name, value: null, error: "no query handler" });
      continue;
    }

    try {
      const value = await queryFn(supabase);
      const { error: insErr } = await supabase.from("metric_snapshots").insert({
        metric_id: def.id,
        value,
        computed_by: "system",
        snapshot_at: new Date().toISOString(),
      });
      if (insErr) throw new Error(insErr.message);
      results.push({ name: def.name, value });
    } catch (e) {
      results.push({ name: def.name, value: null, error: String(e) });
    }
  }

  return new Response(JSON.stringify({ success: true, results }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
};

serve(handler);
