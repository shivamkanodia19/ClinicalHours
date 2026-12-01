import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Bookmark, BookmarkCheck, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { tagBase } from "@/components/dashboard/types";
import { trackFeature } from "@/lib/tracking";
import { logger } from "@/lib/logger";
import { cn } from "@/lib/utils";
import { stateToCode } from "./profileLogic";
import { SignInPrompt } from "./SignInPrompt";
import { useStudentProfile } from "./useStudentProfile";

interface DirectoryRow {
  name: string;
  slug: string;
  city: string | null;
  state: string | null;
  distance_miles?: number | null;
  links?: { facility_website?: string | null } | null;
  application?: {
    status?: string;
    apply_url?: string | null;
    opens_on?: string | null;
    closes_on?: string | null;
    checked_on?: string | null;
    stale?: boolean;
  } | null;
}

const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  accepting: { label: "Accepting", cls: "bg-success-soft text-success" },
  rolling: { label: "Rolling", cls: "bg-info-soft text-info" },
  opening_soon: { label: "Opening soon", cls: "bg-warning-soft text-warning" },
};

function shortDate(s: string | null | undefined): string | null {
  if (!s) return null;
  const d = new Date(`${s.slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** Only follow http(s) links from directory data. */
function safeHref(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function CityPrompt({ onSave }: { onSave: (city: string, state: string) => Promise<boolean> }) {
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = city.trim().length > 1 && !!stateToCode(state);
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        setBusy(true);
        await onSave(city.trim(), state.trim().toUpperCase());
        setBusy(false);
      }}
    >
      <label htmlFor="nearby-city" className="sr-only">City</label>
      <Input id="nearby-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Your city" className="h-8 w-40" maxLength={80} autoComplete="address-level2" />
      <label htmlFor="nearby-state" className="sr-only">State code</label>
      <Input id="nearby-state" value={state} onChange={(e) => setState(e.target.value.slice(0, 2))} placeholder="ST" className="h-8 w-16 uppercase" maxLength={2} autoComplete="address-level1" />
      <Button type="submit" size="sm" disabled={!valid || busy}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : "Show openings"}
      </Button>
    </form>
  );
}

/** Live "where can I apply right now" rows from the directory, near the student's city. */
export function NearbyOpenings({ className }: { className?: string }) {
  const { profile, canEdit, userId, isLoading, update } = useStudentProfile();
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState<string | null>(null);

  const code = stateToCode(profile?.state);
  const city = (profile?.city ?? "").trim();
  const enabled = canEdit && !!code && !!city;

  const { data, isLoading: loadingRows, isError } = useQuery({
    queryKey: ["nearby-openings", code, city.toLowerCase()],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<DirectoryRow[]> => {
      const { data, error } = await supabase.rpc("mcp_search_opportunities", {
        p_state: code!,
        p_city: city,
        p_statuses: ["accepting", "rolling", "opening_soon"],
        p_limit: 5,
      });
      if (error) throw error;
      const rows = (data as { results?: DirectoryRow[] } | null)?.results;
      return Array.isArray(rows) ? rows : [];
    },
  });

  useEffect(() => {
    if (enabled && data) trackFeature("nearby", "viewed", { results: data.length });
  }, [enabled, data]);

  const save = async (row: DirectoryRow) => {
    if (!userId || saving) return;
    setSaving(row.slug);
    try {
      const { data: opp, error: lookupErr } = await supabase.from("opportunities").select("id").eq("slug", row.slug).maybeSingle();
      if (lookupErr || !opp) throw lookupErr ?? new Error("not found");
      const { error } = await supabase.from("saved_opportunities").insert({ user_id: userId, opportunity_id: opp.id });
      // 23505 = already saved: treat as success
      if (error && error.code !== "23505") throw error;
      setSaved((s) => new Set(s).add(row.slug));
      trackFeature("nearby", "save", { slug: row.slug });
    } catch (err) {
      logger.error("Nearby save failed", err);
      toast.error("Could not save that place. Try again in a moment.");
    } finally {
      setSaving(null);
    }
  };

  if (!canEdit) {
    return (
      <section className={className} aria-labelledby="nearby-h">
        <h2 id="nearby-h" className="font-sans text-h4 font-semibold text-foreground">Openings near you</h2>
        <SignInPrompt>See who is taking volunteers in your city.</SignInPrompt>
      </section>
    );
  }
  if (isLoading) return null;

  return (
    <section className={cn("space-y-2", className)} aria-labelledby="nearby-h">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="nearby-h" className="font-sans text-h4 font-semibold text-foreground">
          Openings near {city || "you"}
        </h2>
        {enabled && (
          <Link to={`/opportunities?state=${code}&city=${encodeURIComponent(city)}`} className="link text-meta">
            See all
          </Link>
        )}
      </div>

      {!enabled ? (
        <div className="space-y-1.5">
          <p className="text-ui text-muted-foreground">Add your city to see who is accepting volunteers right now.</p>
          <CityPrompt
            onSave={async (c, s) => {
              const ok = await update({ city: c, state: s });
              if (ok) trackFeature("profile", "field_saved", { field: "location" });
              return ok;
            }}
          />
        </div>
      ) : loadingRows ? (
        <p className="flex items-center gap-2 text-ui text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Checking the directory…
        </p>
      ) : isError ? (
        <p className="text-ui text-muted-foreground">Could not load openings right now.</p>
      ) : !data || data.length === 0 ? (
        <p className="text-ui text-muted-foreground">
          Nothing marked open in {city} today.{" "}
          <Link to={`/opportunities?state=${code}`} className="link">Browse {code}</Link>
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-surface">
          {data.map((r) => {
            const st = STATUS_LABEL[r.application?.status ?? ""] ?? { label: "Check site", cls: "bg-muted text-foreground" };
            const applyHref = safeHref(r.application?.apply_url) ?? safeHref(r.links?.facility_website);
            const checked = shortDate(r.application?.checked_on);
            const opens = r.application?.status === "opening_soon" ? shortDate(r.application?.opens_on) : null;
            const isSaved = saved.has(r.slug);
            return (
              <li key={r.slug} className="flex items-center gap-2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <Link to={`/opportunities/${r.slug}`} className="block truncate text-ui font-medium text-foreground hover:underline">
                    {r.name}
                  </Link>
                  <p className="truncate text-meta text-muted-foreground">
                    {r.distance_miles != null ? `${Math.round(r.distance_miles)} mi` : r.city}
                    {checked ? ` · checked ${checked}${r.application?.stale ? " (may be out of date)" : ""}` : ""}
                    {opens ? ` · opens ${opens}` : ""}
                  </p>
                </div>
                <span className={cn(tagBase, st.cls)}>{st.label}</span>
                {applyHref && (
                  <a
                    href={applyHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="link inline-flex items-center gap-1 text-meta"
                    onClick={() => trackFeature("nearby", "apply_click", { slug: r.slug, status: r.application?.status ?? "unknown" })}
                  >
                    Apply <ExternalLink className="h-3 w-3" aria-hidden /><span className="sr-only"> to {r.name} (opens the facility site)</span>
                  </a>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 shrink-0"
                  disabled={isSaved || saving === r.slug}
                  onClick={() => save(r)}
                  aria-label={isSaved ? `${r.name} saved` : `Save ${r.name}`}
                >
                  {isSaved ? <BookmarkCheck className="h-4 w-4 text-success" aria-hidden /> : <Bookmark className="h-4 w-4" aria-hidden />}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default NearbyOpenings;
