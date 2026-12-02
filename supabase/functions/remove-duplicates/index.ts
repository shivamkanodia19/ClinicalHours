import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { validateOrigin, getCorsHeaders, checkAdminRole } from "../_shared/auth.ts";

const handler = async (req: Request): Promise<Response> => {
  const origin = req.headers.get("origin");
  const corsHeaders = getCorsHeaders(origin);

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Validate Origin header
  const originValidation = validateOrigin(req);
  if (!originValidation.valid) {
    return new Response(
      JSON.stringify({ success: false, error: "Invalid origin" }),
      { status: 403, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }

  // Require an authenticated admin
  const adminCheck = await checkAdminRole(req.headers.get("Authorization"), {});
  if (!adminCheck.isAdmin) {
    return new Response(
      JSON.stringify({ success: false, error: adminCheck.error ?? "Admin access required" }),
      { status: 403, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }

  try {
    // Create Supabase admin client
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Get all opportunities
    const { data: opportunities, error: fetchError } = await supabase
      .from("opportunities")
      .select("id, name, location, created_at")
      .order("created_at", { ascending: true });

    if (fetchError) {
      throw fetchError;
    }

    if (!opportunities || opportunities.length === 0) {
      return new Response(
        JSON.stringify({ success: true, removed: 0, message: "No opportunities found" }),
        { headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Group by name + location (case-insensitive)
    const groups = new Map<string, typeof opportunities>();
    for (const opp of opportunities) {
      const key = `${opp.name.toLowerCase().trim()}|${opp.location.toLowerCase().trim()}`;
      if (!groups.has(key)) {
        groups.set(key, []);
      }
      groups.get(key)!.push(opp);
    }

    // Find duplicates (keep oldest, remove rest)
    const idsToRemove: string[] = [];
    const duplicateGroups: Array<{ name: string; location: string; keep: string; remove: string[] }> = [];

    for (const [key, records] of groups.entries()) {
      if (records.length > 1) {
        const keep = records[0]; // Oldest
        const remove = records.slice(1);
        idsToRemove.push(...remove.map(r => r.id));
        duplicateGroups.push({
          name: keep.name,
          location: keep.location,
          keep: keep.id,
          remove: remove.map(r => r.id),
        });
      }
    }

    if (idsToRemove.length === 0) {
      return new Response(
        JSON.stringify({ success: true, removed: 0, message: "No duplicates found" }),
        { headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Student data (saved places, logged hours, reviews, ...) must move to the kept listing before any delete.
    let dryRun = false;
    try {
      const body = await req.json();
      dryRun = body?.dry_run === true;
    } catch { /* no body = real run */ }

    if (dryRun) {
      const { data: impact, error: impactError } = await supabase.rpc("admin_opportunity_student_impact", { p_ids: idsToRemove });
      if (impactError) throw impactError;
      return new Response(
        JSON.stringify({
          success: true,
          dry_run: true,
          would_remove: idsToRemove.length,
          duplicateGroups: duplicateGroups.length,
          impact,
        }),
        { headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Merge student rows into the kept listing, one removed id at a time. An id whose merge fails is NOT deleted.
    const moved = { saved_places: 0, hour_entries: 0 };
    const errors: string[] = [];
    const mergedIds: string[] = [];
    for (const g of duplicateGroups) {
      for (const removeId of g.remove) {
        const { data, error: mergeError } = await supabase.rpc("merge_opportunity", { p_keep: g.keep, p_remove: removeId });
        if (mergeError) {
          errors.push(`Merge ${removeId} into ${g.keep} failed, not deleted: ${mergeError.message}`);
          continue;
        }
        moved.saved_places += Number(data?.saved_places ?? 0);
        moved.hour_entries += Number(data?.hour_entries ?? 0);
        mergedIds.push(removeId);
      }
    }

    // Delete the merged duplicates in batches
    const BATCH_SIZE = 100;
    let removed = 0;

    for (let i = 0; i < mergedIds.length; i += BATCH_SIZE) {
      const batch = mergedIds.slice(i, i + BATCH_SIZE);
      const { error: deleteError } = await supabase
        .from("opportunities")
        .delete()
        .in("id", batch);

      if (deleteError) {
        errors.push(`Batch ${Math.floor(i/BATCH_SIZE) + 1}: ${deleteError.message}`);
      } else {
        removed += batch.length;
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        removed,
        duplicateGroups: duplicateGroups.length,
        moved,
        errors: errors.length > 0 ? errors : undefined,
      }),
      { headers: { "Content-Type": "application/json", ...corsHeaders } }
    );

  } catch (error) {
    console.error("Error removing duplicates:", error);
    return new Response(
      JSON.stringify({ success: false, error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }
};

serve(handler);

