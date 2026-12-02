import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Bookmark, BookmarkCheck, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CityAutocomplete } from "@/components/CityAutocomplete";
import { useSavedOpportunities } from "@/components/opportunities/useSavedOpportunities";
import { checkedOnLabel, nearestOpenings, pickNearby, splitCityState, type WithMiles } from "@/components/dashboard/dashboardValue";
import { geocodeCity } from "@/lib/api/placeLookup";
import { STATE_NAME_BY_ABBR, formatDistance } from "@/components/opportunities/opportunityUtils";
import { tagBase } from "@/components/dashboard/types";
import { toISODate } from "@/lib/tracker/rows";
import { trackFeature } from "@/lib/tracking";
import { cn } from "@/lib/utils";
import { stateToCode } from "./profileLogic";
import { SignInPrompt } from "./SignInPrompt";
import { EmailReachHint } from "./EmailReachHint";
import { isPrefOn } from "./emailPrefsState";
import { useEmailPreferences } from "./useEmailPreferences";
import { useEmailVerified } from "@/hooks/useEmailVerified";
import { useStudentProfile } from "./useStudentProfile";

interface DirectoryRow {
  /** opportunities.id, looked up by slug after the search (the directory RPC does not return it). */
  id?: string;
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

export function CityPrompt({ onSave }: { onSave: (city: string, state: string) => Promise<boolean> }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-1">
      <label htmlFor="nearby-city" className="sr-only">Your city</label>
      <CityAutocomplete
        value={value}
        onValueChange={async (picked) => {
          setValue(picked);
          const parts = splitCityState(picked);
          if (!parts || !stateToCode(parts.state)) {
            setError("Pick a city from the list so we know the state.");
            return;
          }
          setError(null);
          const ok = await onSave(parts.city.slice(0, 100), parts.state);
          if (!ok) setValue("");
        }}
        placeholder="Search for your city…"
        className="h-9 w-full"
      />
      {error && <p className="text-meta text-destructive" role="alert">{error}</p>}
    </div>
  );
}

function NearbySkeleton() {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Loading places near you">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="space-y-1.5 rounded-md border border-border bg-surface px-3 py-2">
          <Skeleton className="h-4 w-3/5" />
          <Skeleton className="h-3 w-2/5" />
        </div>
      ))}
    </div>
  );
}

/** Live "where can I apply right now" rows from the directory, near the student's city. */
export function NearbyOpenings({ className }: { className?: string }) {
  const { profile, canEdit, isLoading, update } = useStudentProfile();
  const { savedIds, pendingIds, toggle } = useSavedOpportunities("dashboard");
  const emailPrefs = useEmailPreferences();
  const wantsOpeningsEmail = !emailPrefs.isLoading && isPrefOn(emailPrefs.prefs, "openings");

  const code = stateToCode(profile?.state);
  const city = (profile?.city ?? "").trim();
  const enabled = canEdit && !!code && !!city;

  // Same origin as Explore's default sort (the geocoded profile city, same query key and cache), so both screens measure
  // from one point. The directory's own distance is measured from a city centroid and banded, so it is not used when
  // the geocode works.
  const originQuery = useQuery({
    queryKey: ["geocode-city", city.toLowerCase(), code],
    enabled,
    staleTime: Infinity,
    retry: false,
    queryFn: () => geocodeCity(city, STATE_NAME_BY_ABBR[code!]),
  });
  const origin = originQuery.data ?? null;
  const originPending = enabled && originQuery.isLoading;

  const { data, isLoading: loadingRows, isError } = useQuery({
    queryKey: ["nearby-openings", code, city.toLowerCase(), origin?.lat ?? null, origin?.lng ?? null],
    enabled: enabled && !originPending,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Array<WithMiles<DirectoryRow>>> => {
      const { data, error } = await supabase.rpc("mcp_search_opportunities", {
        p_state: code!,
        p_city: city,
        p_statuses: ["accepting", "rolling", "opening_soon"],
        p_limit: 25,
      });
      if (error) throw error;
      const rows = (data as { results?: DirectoryRow[] } | null)?.results;
      const open = pickNearby(Array.isArray(rows) ? rows : [], 25);
      if (open.length === 0) return [];
      // One small lookup so Save can use the same saved-state hook as the listing pages, and so each place can be
      // measured from the origin with the same formula Explore uses.
      const { data: ids } = await supabase.from("opportunities").select("id, slug, latitude, longitude").in("slug", open.map((r) => r.slug));
      const idBySlug = new Map((ids ?? []).map((o) => [o.slug as string, o.id as string]));
      const coords = new Map<string, { lat: number; lng: number }>();
      for (const o of ids ?? []) {
        if (o.latitude != null && o.longitude != null) coords.set(o.slug as string, { lat: Number(o.latitude), lng: Number(o.longitude) });
      }
      return nearestOpenings(open, coords, origin, 3).map((r) => ({ ...r, id: idBySlug.get(r.slug) }));
    },
  });

  useEffect(() => {
    if (enabled && data) trackFeature("nearby", "viewed", { results: data.length });
  }, [enabled, data]);

  const today = useMemo(() => toISODate(new Date()), []);

  if (!canEdit) {
    return (
      <section className={className} aria-labelledby="nearby-h">
        <h2 id="nearby-h" className="font-sans text-h4 font-semibold text-foreground">Openings near you</h2>
        <SignInPrompt>See who is taking volunteers in your city.</SignInPrompt>
      </section>
    );
  }
  if (isLoading) {
    return (
      <section className={cn("space-y-2", className)} aria-labelledby="nearby-h">
        <h2 id="nearby-h" className="font-sans text-h4 font-semibold text-foreground">Openings near you</h2>
        <NearbySkeleton />
      </section>
    );
  }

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
          <p className="text-ui text-muted-foreground">
            {wantsOpeningsEmail
              ? "You asked for emails about new places. Add your city so we know where."
              : "Add your city to see places accepting volunteers near you."}
          </p>
          <CityPrompt
            onSave={async (c, s) => {
              const ok = await update({ city: c, state: s });
              if (ok) trackFeature("profile", "field_saved", { field: "location" });
              return ok;
            }}
          />
        </div>
      ) : loadingRows || originPending ? (
        <NearbySkeleton />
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
            const checked = checkedOnLabel(r.application?.checked_on, today, r.application?.stale === true);
            const opens = r.application?.status === "opening_soon" ? shortDate(r.application?.opens_on) : null;
            const isSaved = !!r.id && savedIds.has(r.id);
            return (
              <li key={r.slug} className="flex items-center gap-2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <Link to={`/opportunities/${r.slug}`} className="block truncate text-ui font-medium text-foreground hover:underline">
                    {r.name}
                  </Link>
                  <p className="truncate text-meta text-muted-foreground">
                    {formatDistance(r.miles) ?? r.city}
                    {checked ? ` · ${checked}` : ""}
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
                  size="sm"
                  className="h-8 shrink-0 gap-1 px-2"
                  disabled={!r.id || pendingIds.has(r.id)}
                  onClick={() => {
                    if (!r.id) return;
                    if (!isSaved) trackFeature("nearby", "save", { slug: r.slug });
                    // useSavedOpportunities refreshes the tracker-backed dashboard cards.
                    void toggle(r.id);
                  }}
                  aria-pressed={isSaved}
                  aria-label={isSaved ? `${r.name} saved. Remove from tracker` : `Save ${r.name}`}
                >
                  {isSaved ? <BookmarkCheck className="h-4 w-4 text-success" aria-hidden /> : <Bookmark className="h-4 w-4" aria-hidden />}
                  <span className="text-meta" aria-hidden>{isSaved ? "Saved" : "Save"}</span>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {enabled && <OpeningsEmailOffer city={city} />}
    </section>
  );
}

const OFFER_DISMISSED_KEY = "ch_nearby_email_offer_dismissed";

/** One dismissible line under the list, offered right when a city is set and the person has not asked for these emails. */
function OpeningsEmailOffer({ city }: { city: string }) {
  const { userId } = useStudentProfile();
  const { prefs, isLoading, enabled, setPref } = useEmailPreferences();
  const { needsVerification, loading: verifying } = useEmailVerified();
  const storageKey = `${OFFER_DISMISSED_KEY}:${userId ?? ""}`;
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === "1";
    } catch {
      return false;
    }
  });
  const [busy, setBusy] = useState(false);

  if (!enabled || isLoading || verifying || dismissed || isPrefOn(prefs, "openings")) return null;
  // Unconfirmed email sign-ups get the confirm prompt instead (it stays hidden while sending is off).
  if (needsVerification) return <EmailReachHint kind="openings" verifyOnly className="pt-1" />;

  const yes = async () => {
    setBusy(true);
    if (await setPref("openings", true)) {
      trackFeature("nearby", "email_offer_yes", {});
      toast.success("Turned on. You can change this in Settings.");
    }
    setBusy(false);
  };
  const no = () => {
    try {
      localStorage.setItem(storageKey, "1");
    } catch {
      /* storage unavailable */
    }
    setDismissed(true);
  };

  return (
    <p className="pt-1 text-meta text-muted-foreground">
      Want an email when a new place opens in {city}?{" "}
      <button type="button" className="link font-medium disabled:opacity-60" onClick={() => void yes()} disabled={busy}>
        Yes, email me
      </button>{" "}
      <button type="button" className="link disabled:opacity-60" onClick={no} disabled={busy}>
        No thanks
      </button>
    </p>
  );
}

export default NearbyOpenings;
