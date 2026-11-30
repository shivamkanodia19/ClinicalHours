import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  CalendarClock,
  ChevronRight,
  Clock,
  ExternalLink,
  Globe,
  Info,
  Loader2,
  Mail,
  MapPin,
  MapPinOff,
  Phone,
  ShieldCheck,
  Star,
  Users,
} from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SEO } from "@/components/SEO";
import HospitalLogo from "@/components/HospitalLogo";
import { FindApplicationButton } from "@/components/FindApplicationButton";
import { useAccountGate } from "@/components/opportunities/SignInPrompt";
import { useSavedOpportunities } from "@/components/opportunities/useSavedOpportunities";
import {
  STATE_NAME_BY_ABBR,
  cleanHours,
  ensureHttps,
  formatDistance,
  hostOf,
  opportunityPath,
  parseLocation,
  typeBadgeClass,
  typeLabel,
} from "@/components/opportunities/opportunityUtils";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePremiumStatus } from "@/hooks/usePremiumStatus";
import { logger } from "@/lib/logger";
import { trackOpportunityViewed, trackOutboundApplyClick } from "@/lib/tracking";
import { isPositionDeadlinePassed } from "@/lib/positionAvailability";
import { SITE_URL, absoluteUrl } from "@/lib/site";
import { cn } from "@/lib/utils";
import { POSITION_TYPE_LABELS } from "@/types/positions";
import type { PositionType } from "@/types/positions";

const ReviewsList = lazy(() => import("@/components/ReviewsList"));
const ReviewForm = lazy(() => import("@/components/ReviewForm"));
const ReminderDialog = lazy(() => import("@/components/ReminderDialog").then((m) => ({ default: m.ReminderDialog })));
const QASection = lazy(() => import("@/components/QASection").then((m) => ({ default: m.QASection })));

interface ActivePosition {
  id: string;
  title: string;
  position_type: PositionType;
  hours_per_week: number | null;
  application_deadline: string | null;
  spots_available: number | null;
}

interface DetailOpportunity {
  id: string;
  name: string;
  type: string;
  slug: string | null;
  location: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  hours_required: string | null;
  acceptance_likelihood: string | null;
  description: string | null;
  requirements: string[];
  phone: string | null;
  email: string | null;
  website: string | null;
  hospital_id: string | null;
  logo_url: string | null;
  avg_rating: number | null;
  review_count: number;
  last_verified_at?: string | null;
  verification_source?: string | null;
  application_method?: string | null;
  seasonality?: string | null;
  link_status?: string | null;
}

interface NearbyOpportunity {
  id: string;
  name: string;
  type: string;
  location: string;
  slug: string | null;
  distance: number | null;
}

const METHOD_LABEL: Record<string, string> = {
  internal: "Apply on the organization's site",
  external: "Online application portal",
  email: "Apply by email",
  phone: "Apply by phone",
  in_person: "Apply in person",
};

const SEASON_LABEL: Record<string, string> = {
  "year-round": "Year-round",
  "summer-only": "Summer only",
  "window-closed": "Application window closed",
};

const ACCEPTANCE_LABEL: Record<string, string> = {
  high: "Usually accepting volunteers",
  medium: "Varies; contact to confirm",
  low: "Competitive",
};

function toDetail(row: Record<string, unknown>): DetailOpportunity {
  const num = (v: unknown) => (v == null ? null : Number(v));
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    type: String(row.type ?? ""),
    slug: (row.slug as string) ?? null,
    location: String(row.location ?? ""),
    address: (row.address as string) ?? null,
    latitude: num(row.latitude),
    longitude: num(row.longitude),
    hours_required: (row.hours_required as string) ?? null,
    acceptance_likelihood: (row.acceptance_likelihood as string) ?? null,
    description: (row.description as string) ?? null,
    requirements: ((row.requirements as string[] | null) ?? []).filter(Boolean),
    phone: (row.phone as string) ?? null,
    email: (row.email as string) ?? null,
    website: (row.website as string) ?? null,
    hospital_id: (row.hospital_id as string) ?? null,
    logo_url: (row.logo_url as string) ?? null,
    avg_rating: num(row.avg_rating),
    review_count: Number(row.review_count ?? 0),
  };
}

/** Mounts children once the placeholder scrolls near the viewport (immediately if IO is unavailable). */
function LazyMount({ children, fallback, rootMargin = "400px" }: { children: ReactNode; fallback: ReactNode; rootMargin?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(() => typeof window === "undefined" || !("IntersectionObserver" in window));
  useEffect(() => {
    if (visible || !ref.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin },
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, [visible, rootMargin]);
  return <div ref={ref}>{visible ? <Suspense fallback={fallback}>{children}</Suspense> : fallback}</div>;
}

function SectionCard({ id, title, children, className, action }: { id?: string; title: string; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <section aria-labelledby={id} className={cn("rounded-2xl border border-border bg-card p-5 shadow-elev-sm sm:p-6", className)}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function DetailSkeleton() {
  return (
    <div className="mx-auto max-w-6xl" role="status" aria-label="Loading opportunity">
      <Skeleton className="h-4 w-48" />
      <div className="mt-6 flex items-start gap-4">
        <Skeleton className="h-16 w-16 rounded-lg" />
        <div className="flex-1 space-y-3">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      </div>
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <Skeleton className="h-40 rounded-2xl" />
          <Skeleton className="h-56 rounded-2xl" />
        </div>
        <Skeleton className="hidden h-64 rounded-2xl lg:block" />
      </div>
    </div>
  );
}

const OpportunityDetail = () => {
  const { slug = "" } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isGuest } = useAuth();
  const { isPremium } = usePremiumStatus();
  const { ensure, gate } = useAccountGate();
  const saved = useSavedOpportunities("detail");

  const [opportunity, setOpportunity] = useState<DetailOpportunity | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [activePositions, setActivePositions] = useState<ActivePosition[]>([]);
  const [nearby, setNearby] = useState<NearbyOpportunity[] | null>(null);
  const [reviewRefresh, setReviewRefresh] = useState(0);

  // ── Load ───────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    (async () => {
      try {
        let { data, error } = await supabase.from("opportunities_with_ratings").select("*").eq("slug", slug).maybeSingle();
        if (!data && !error && /^[0-9a-f-]{36}$/i.test(slug)) {
          ({ data, error } = await supabase.from("opportunities_with_ratings").select("*").eq("id", slug).maybeSingle());
        }
        if (error) throw error;
        if (cancelled) return;
        if (!data) {
          setOpportunity(null);
          return;
        }
        const detail = toDetail(data as Record<string, unknown>);
        setOpportunity(detail);
        // Canonicalise /opportunities/<uuid> → /opportunities/<slug>.
        if (detail.slug && detail.slug !== slug) {
          navigate(`/opportunities/${detail.slug}${location.search}`, { replace: true, state: location.state });
        }
        // Trust fields live on the base table only.
        const { data: extra } = await supabase
          .from("opportunities")
          .select("last_verified_at, verification_source, application_method, seasonality, link_status")
          .eq("id", detail.id)
          .maybeSingle();
        if (!cancelled && extra) setOpportunity((prev) => (prev && prev.id === detail.id ? { ...prev, ...extra } : prev));
      } catch (err) {
        logger.error("Error fetching opportunity", err);
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // location.* intentionally excluded: only refetch when the slug changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const oppId = opportunity?.id;

  // View event: once per opportunity.
  const trackedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!oppId || trackedRef.current === oppId) return;
    trackedRef.current = oppId;
    const state = (location.state ?? {}) as { position?: number };
    trackOpportunityViewed(oppId, {
      source: "detail",
      slug: opportunity?.slug ?? undefined,
      ...(typeof state.position === "number" ? { position: state.position } : {}),
    });
  }, [oppId, opportunity?.slug, location.state]);

  // Internal positions ("Apply on ClinicalHours").
  useEffect(() => {
    setActivePositions([]);
    if (!oppId) return;
    let cancelled = false;
    (async () => {
      const { data: pages } = await supabase.from("hospital_pages").select("id").eq("hospital_id", oppId).limit(1);
      if (!pages?.length) return;
      const { data: positions } = await supabase
        .from("hospital_positions")
        .select("id, title, position_type, hours_per_week, application_deadline, spots_available")
        .eq("hospital_page_id", pages[0].id)
        .eq("status", "active")
        .order("created_at", { ascending: false });
      if (cancelled) return;
      setActivePositions(((positions as ActivePosition[]) ?? []).filter((p) => !isPositionDeadlinePassed(p.application_deadline)));
    })();
    return () => {
      cancelled = true;
    };
  }, [oppId]);

  // Nearby opportunities.
  useEffect(() => {
    setNearby(null);
    if (!opportunity || opportunity.latitude == null || opportunity.longitude == null) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.rpc("get_opportunities_by_distance", {
        user_lat: opportunity.latitude!,
        user_lon: opportunity.longitude!,
        page_limit: 7,
        page_offset: 0,
        max_distance_miles: 60,
      });
      if (cancelled) return;
      if (error) {
        setNearby([]);
        return;
      }
      const rows = ((data ?? []) as Array<{ id: string; name: string; type: string; location: string; distance_miles: number | null }>)
        .filter((r) => r.id !== opportunity.id)
        .slice(0, 6);
      let slugMap = new Map<string, string | null>();
      if (rows.length) {
        const { data: s } = await supabase.from("opportunities").select("id, slug").in("id", rows.map((r) => r.id));
        slugMap = new Map((s ?? []).map((r) => [r.id, r.slug]));
      }
      if (cancelled) return;
      setNearby(
        rows.map((r) => ({
          id: r.id,
          name: r.name,
          type: r.type,
          location: r.location,
          slug: slugMap.get(r.id) ?? null,
          distance: r.distance_miles != null ? Number(r.distance_miles) : null,
        })),
      );
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oppId]);

  const handleReviewSubmitted = async () => {
    setReviewRefresh((n) => n + 1);
    if (!oppId) return;
    const { data } = await supabase.from("opportunities_with_ratings").select("avg_rating, review_count").eq("id", oppId).maybeSingle();
    if (data) {
      setOpportunity((prev) =>
        prev ? { ...prev, avg_rating: data.avg_rating != null ? Number(data.avg_rating) : null, review_count: Number(data.review_count ?? 0) } : prev,
      );
    }
  };

  // ── Derived ────────────────────────────────────────────────────────
  const place = useMemo(() => parseLocation(opportunity?.location), [opportunity?.location]);
  const placeLabel = opportunity ? (place.state ? `${place.city}, ${place.state}` : opportunity.location) : "";
  const isSaved = oppId ? saved.savedIds.has(oppId) : false;
  const websiteUrl = opportunity?.website ? ensureHttps(opportunity.website) : null;
  const websiteHost = hostOf(opportunity?.website);
  const hours = cleanHours(opportunity?.hours_required);
  const rated = (opportunity?.review_count ?? 0) > 0 && opportunity?.avg_rating != null;

  const handleSave = () => {
    if (!oppId) return;
    if (!ensure(isSaved ? "manage saved opportunities" : "save this opportunity")) return;
    void saved.toggle(oppId);
  };

  const onOutbound = (url: string | null | undefined, label: string) => {
    if (oppId) trackOutboundApplyClick(oppId, url, { source: "detail", label });
  };

  const applyInternally = (positionId: string) => {
    if (!ensure("apply to this position")) return;
    navigate(`/apply/${positionId}`);
  };

  // ── SEO ────────────────────────────────────────────────────────────
  const canonicalPath = opportunity ? opportunityPath(opportunity) : `/opportunities/${slug}`;
  const seo = useMemo(() => {
    if (!opportunity) return null;
    const title = `${opportunity.name} — Clinical Volunteering & Shadowing in ${placeLabel}`;
    const fallbackDesc = `${typeLabel(opportunity.type)} in ${placeLabel}. See how to volunteer or shadow at ${opportunity.name}, hours, requirements and student reviews on ClinicalHours.`;
    const description = opportunity.description?.trim() || fallbackDesc;
    const url = absoluteUrl(canonicalPath);
    const schemaType = opportunity.type === "hospital" ? "Hospital" : opportunity.type === "clinic" ? "MedicalClinic" : "MedicalOrganization";
    const org: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": schemaType,
      "@id": `${url}#org`,
      name: opportunity.name,
      url,
      ...(opportunity.description ? { description: opportunity.description } : {}),
      ...(websiteUrl ? { sameAs: [websiteUrl] } : {}),
      ...(opportunity.phone ? { telephone: opportunity.phone } : {}),
      ...(opportunity.logo_url ? { logo: opportunity.logo_url } : {}),
      address: {
        "@type": "PostalAddress",
        ...(opportunity.address ? { streetAddress: opportunity.address } : {}),
        addressLocality: place.city || opportunity.location,
        ...(place.state ? { addressRegion: place.state } : {}),
        addressCountry: "US",
      },
      ...(opportunity.latitude != null && opportunity.longitude != null
        ? { geo: { "@type": "GeoCoordinates", latitude: opportunity.latitude, longitude: opportunity.longitude } }
        : {}),
      ...(opportunity.review_count > 0 && opportunity.avg_rating != null
        ? {
            aggregateRating: {
              "@type": "AggregateRating",
              ratingValue: Number(opportunity.avg_rating.toFixed(2)),
              reviewCount: opportunity.review_count,
              bestRating: 5,
              worstRating: 1,
            },
          }
        : {}),
    };
    const crumbs: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
        { "@type": "ListItem", position: 2, name: "Opportunities", item: `${SITE_URL}/opportunities` },
        { "@type": "ListItem", position: 3, name: opportunity.name, item: url },
      ],
    };
    return { title, description: description.slice(0, 158).trim(), jsonLd: [org, crumbs] };
  }, [opportunity, placeLabel, place, canonicalPath, websiteUrl]);

  // ── Render ─────────────────────────────────────────────────────────
  if (loading && !opportunity) {
    return (
      <PageShell>
        {/* No <SEO> while loading: keep the prerendered title/meta until the data arrives. */}
        <DetailSkeleton />
      </PageShell>
    );
  }

  if (!opportunity) {
    return (
      <PageShell>
        <SEO title={loadError ? "Something went wrong" : "Opportunity not found"} noindex />
        <div className="mx-auto max-w-xl pt-8">
          <EmptyState
            icon={MapPinOff}
            title={loadError ? "We couldn't load this opportunity" : "Opportunity not found"}
            description={loadError ? "Check your connection and try again." : "This listing may have moved or been removed."}
            action={
              <>
                {loadError && (
                  <Button variant="outline" onClick={() => window.location.reload()}>
                    Try again
                  </Button>
                )}
                <Button asChild>
                  <Link to="/opportunities">Browse opportunities</Link>
                </Button>
              </>
            }
          />
        </div>
      </PageShell>
    );
  }

  const stateName = place.state ? STATE_NAME_BY_ABBR[place.state] : null;
  const facts: Array<{ icon: typeof Clock; label: string; value: ReactNode }> = [
    { icon: Info, label: "Type", value: typeLabel(opportunity.type) },
    { icon: MapPin, label: "Location", value: opportunity.address ? `${opportunity.address}, ${placeLabel}` : placeLabel },
    ...(hours ? [{ icon: Clock, label: "Time commitment", value: hours }] : []),
    ...(opportunity.acceptance_likelihood && ACCEPTANCE_LABEL[opportunity.acceptance_likelihood]
      ? [{ icon: Users, label: "Availability", value: ACCEPTANCE_LABEL[opportunity.acceptance_likelihood] }]
      : []),
    ...(opportunity.application_method && METHOD_LABEL[opportunity.application_method]
      ? [{ icon: ArrowUpRight, label: "How to apply", value: METHOD_LABEL[opportunity.application_method] }]
      : []),
    ...(opportunity.seasonality
      ? [{ icon: CalendarClock, label: "Season", value: SEASON_LABEL[opportunity.seasonality] ?? opportunity.seasonality }]
      : []),
    ...(opportunity.last_verified_at
      ? [
          {
            icon: ShieldCheck,
            label: "Last verified",
            value: `${new Date(opportunity.last_verified_at).toLocaleDateString("en-US", { month: "short", year: "numeric" })}${
              opportunity.verification_source ? ` · ${opportunity.verification_source}` : ""
            }`,
          },
        ]
      : []),
  ];

  const saveButton = (full = false) => (
    <Button
      variant={isSaved ? "secondary" : "outline"}
      onClick={handleSave}
      disabled={saved.loading || saved.pendingIds.has(opportunity.id)}
      aria-pressed={isSaved}
      className={cn("gap-2", full && "w-full")}
    >
      {saved.pendingIds.has(opportunity.id) ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : isSaved ? (
        <BookmarkCheck className="h-4 w-4 text-brand-soft" />
      ) : (
        <Bookmark className="h-4 w-4" />
      )}
      {isSaved ? "Saved" : "Save"}
    </Button>
  );

  const websiteButton = (full = false) =>
    websiteUrl ? (
      <Button asChild className={cn("gap-2", full && "w-full")}>
        <a href={websiteUrl} target="_blank" rel="noopener noreferrer" onClick={() => onOutbound(websiteUrl, "website")}>
          Visit website
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </a>
      </Button>
    ) : null;

  const hasTabBar = !!user || isGuest;

  return (
    <PageShell mainClassName="pb-40 sm:pb-24 md:pb-16">
      {seo && <SEO title={seo.title} description={seo.description} path={canonicalPath} jsonLd={seo.jsonLd} />}

      <div className="mx-auto max-w-6xl">
        {/* Breadcrumbs */}
        <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li>
              <Link to="/" className="hover:text-foreground">
                Home
              </Link>
            </li>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <li>
              <Link to="/opportunities" className="hover:text-foreground">
                Opportunities
              </Link>
            </li>
            {place.state && stateName && (
              <>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                <li>
                  <Link to={`/opportunities?state=${place.state}`} className="hover:text-foreground">
                    {stateName}
                  </Link>
                </li>
              </>
            )}
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <li aria-current="page" className="max-w-[16rem] truncate text-foreground">
              {opportunity.name}
            </li>
          </ol>
        </nav>

        {/* Hero header */}
        <header className="mt-6 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <HospitalLogo logoUrl={opportunity.logo_url} hospitalName={opportunity.name} size="lg" />
            <div className="min-w-0">
              <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium", typeBadgeClass(opportunity.type))}>
                {typeLabel(opportunity.type)}
              </span>
              <h1 className="mt-2 text-2xl font-semibold leading-tight tracking-tight sm:text-3xl md:text-4xl">{opportunity.name}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                  {placeLabel}
                </span>
                {rated && (
                  <a href="#community" className="inline-flex items-center gap-1 tabular-nums hover:text-foreground">
                    <Star className="h-4 w-4 fill-warning text-warning" aria-hidden="true" />
                    <span className="text-foreground">{opportunity.avg_rating!.toFixed(1)}</span>
                    <span>
                      ({opportunity.review_count} review{opportunity.review_count === 1 ? "" : "s"})
                    </span>
                  </a>
                )}
                {websiteHost && (
                  <span className="inline-flex items-center gap-1.5">
                    <Globe className="h-4 w-4" aria-hidden="true" />
                    {websiteHost}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="hidden shrink-0 gap-2 sm:flex">
            {saveButton()}
            {websiteButton()}
          </div>
        </header>

        <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          {/* ── Main column ───────────────────────────────────── */}
          <div className="min-w-0 space-y-6">
            <SectionCard id="about" title={`About ${opportunity.name}`}>
              {opportunity.description ? (
                <p className="whitespace-pre-line text-[0.95rem] leading-relaxed text-muted-foreground">{opportunity.description}</p>
              ) : (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {opportunity.name} is a {typeLabel(opportunity.type).toLowerCase()} in {placeLabel}. Many sites like this
                  run volunteer, patient-support or shadowing programs for pre-health students. Check the organization's
                  website or contact its volunteer office to confirm current openings.
                </p>
              )}
              <dl className="mt-6 grid gap-x-6 gap-y-4 border-t border-border pt-5 sm:grid-cols-2">
                {facts.map((f) => (
                  <div key={f.label} className="flex gap-3">
                    <f.icon className="mt-0.5 h-4 w-4 shrink-0 text-brand-soft" aria-hidden="true" />
                    <div className="min-w-0">
                      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{f.label}</dt>
                      <dd className="mt-0.5 break-words text-sm text-foreground">{f.value}</dd>
                    </div>
                  </div>
                ))}
              </dl>
            </SectionCard>

            <SectionCard id="requirements" title="Requirements">
              {opportunity.requirements.length > 0 ? (
                <ul className="space-y-2">
                  {opportunity.requirements.map((r) => (
                    <li key={r} className="flex gap-2.5 text-sm text-foreground">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                      {r}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  No specific requirements are listed. Most hospital volunteer programs ask for a minimum age (often 16 or
                  18), a background check, immunization records (including a TB test and flu shot) and an orientation.
                  Confirm the details with the organization before applying.
                </p>
              )}
            </SectionCard>

            {activePositions.length > 0 && (
              <SectionCard id="positions" title="Open positions on ClinicalHours">
                <ul className="space-y-3">
                  {activePositions.map((pos) => (
                    <li key={pos.id} className="flex flex-col gap-3 rounded-xl border border-border bg-surface-raised p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="font-medium">{pos.title}</p>
                        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
                          <span>{POSITION_TYPE_LABELS[pos.position_type]}</span>
                          {pos.hours_per_week != null && <span>{pos.hours_per_week} hrs/week</span>}
                          {pos.application_deadline && <span>Due {new Date(pos.application_deadline).toLocaleDateString()}</span>}
                          {pos.spots_available != null && (
                            <span>
                              {pos.spots_available} spot{pos.spots_available === 1 ? "" : "s"} left
                            </span>
                          )}
                        </p>
                      </div>
                      <Button onClick={() => applyInternally(pos.id)} className="shrink-0">
                        Apply now
                      </Button>
                    </li>
                  ))}
                </ul>
              </SectionCard>
            )}

            <SectionCard id="how-to-apply" title="How to apply">
              <ol className="space-y-4">
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 text-xs font-semibold text-brand-soft">1</span>
                  <p className="text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">Find the volunteer or shadowing page.</span>{" "}
                    {websiteUrl ? "Start on the organization's website and look for “Volunteer”, “Careers” or “Student programs”." : "Search the organization's name with “volunteer” or call the main line and ask for volunteer services."}
                  </p>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 text-xs font-semibold text-brand-soft">2</span>
                  <p className="text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">Contact the volunteer office.</span> Ask about openings,
                    minimum age, the weekly commitment and whether they offer shadowing.
                  </p>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 text-xs font-semibold text-brand-soft">3</span>
                  <p className="text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">Save it and track your progress.</span> Saved sites appear on
                    your dashboard, where you can log hours once you start.
                  </p>
                </li>
              </ol>
              <div className="mt-5 flex flex-wrap gap-2 border-t border-border pt-5">
                {opportunity.phone && (
                  <Button variant="outline" asChild className="gap-2">
                    <a href={`tel:${opportunity.phone}`} onClick={() => onOutbound(`tel:${opportunity.phone}`, "phone")}>
                      <Phone className="h-4 w-4" aria-hidden="true" />
                      {opportunity.phone}
                    </a>
                  </Button>
                )}
                {opportunity.email && (
                  <Button variant="outline" asChild className="gap-2">
                    <a href={`mailto:${opportunity.email}`} onClick={() => onOutbound(`mailto:${opportunity.email}`, "email")}>
                      <Mail className="h-4 w-4" aria-hidden="true" />
                      Email
                    </a>
                  </Button>
                )}
                {websiteButton()}
              </div>
            </SectionCard>

            {/* Community: lazy-loaded */}
            <section id="community" aria-labelledby="community-title" className="scroll-mt-24 rounded-2xl border border-border bg-card p-5 shadow-elev-sm sm:p-6">
              <h2 id="community-title" className="text-lg font-semibold">
                Reviews &amp; questions
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">From students who have volunteered or shadowed here.</p>
              <LazyMount fallback={<div className="mt-5 space-y-3"><Skeleton className="h-10 w-full" /><Skeleton className="h-24 w-full" /></div>}>
                <Tabs defaultValue="reviews" className="mt-5 w-full">
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="reviews">Reviews{opportunity.review_count > 0 ? ` (${opportunity.review_count})` : ""}</TabsTrigger>
                    <TabsTrigger value="qa">Q&amp;A</TabsTrigger>
                  </TabsList>
                  <TabsContent value="reviews" className="mt-5 space-y-4">
                    <ReviewForm opportunityId={opportunity.id} opportunityName={opportunity.name} onReviewSubmitted={handleReviewSubmitted} />
                    <ReviewsList opportunityId={opportunity.id} refreshTrigger={reviewRefresh} />
                  </TabsContent>
                  <TabsContent value="qa" className="mt-5">
                    <QASection opportunityId={opportunity.id} opportunityName={opportunity.name} />
                  </TabsContent>
                </Tabs>
              </LazyMount>
            </section>
          </div>

          {/* ── Sidebar ─────────────────────────────────────────── */}
          <aside className="space-y-6 lg:sticky lg:top-[calc(var(--nav-height)+1.5rem)] lg:self-start">
            <div className="rounded-2xl border border-border bg-card p-5 shadow-elev-sm">
              <h2 className="text-base font-semibold">Ready to apply?</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {websiteHost ? `Applications happen on ${websiteHost}.` : "Contact the organization directly to apply."}
              </p>
              <div className="mt-4 flex flex-col gap-2">
                {websiteButton(true)}
                {activePositions.length === 0 && (
                  <FindApplicationButton
                    key={opportunity.id}
                    opportunityId={opportunity.id}
                    opportunityName={opportunity.name}
                    websiteHint={opportunity.website}
                    isPremium={isPremium}
                    onRequireAuth={() => ensure("find the application link")}
                    onOutboundClick={(url) => onOutbound(url, "found_link")}
                  />
                )}
                {saveButton(true)}
                {user && (
                  <Suspense fallback={<Skeleton className="h-10 w-full" />}>
                  <ReminderDialog
                    opportunityId={opportunity.id}
                    opportunityName={opportunity.name}
                    opportunityLocation={opportunity.location}
                    opportunityDescription={opportunity.description || undefined}
                    opportunityWebsite={opportunity.website || undefined}
                    userId={user.id}
                  />
                  </Suspense>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card p-5 shadow-elev-sm">
              <h2 className="text-base font-semibold">Nearby opportunities</h2>
              {nearby === null && opportunity.latitude != null ? (
                <div className="mt-4 space-y-3" aria-hidden="true">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-10 w-full" />
                  ))}
                </div>
              ) : nearby && nearby.length > 0 ? (
                <ul className="mt-3 divide-y divide-border">
                  {nearby.map((n) => (
                    <li key={n.id}>
                      <Link to={opportunityPath(n)} className="group flex items-center gap-3 py-2.5 focus-visible:outline-none">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium group-hover:text-brand-soft group-focus-visible:text-brand-soft">{n.name}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {typeLabel(n.type)} · {n.location}
                          </p>
                        </div>
                        {formatDistance(n.distance) && (
                          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatDistance(n.distance)}</span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">No other listings within 60 miles yet.</p>
              )}
              {place.state && (
                <Link to={`/opportunities?state=${place.state}`} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-soft hover:underline">
                  All opportunities in {stateName ?? place.state}
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
          </aside>
        </div>
      </div>

      {/* Mobile sticky CTA */}
      <div
        className="glass fixed inset-x-0 z-30 border-t border-border p-3 sm:hidden"
        style={{ bottom: hasTabBar ? "calc(56px + env(safe-area-inset-bottom))" : 0, paddingBottom: hasTabBar ? undefined : "calc(0.75rem + env(safe-area-inset-bottom))" }}
      >
        <div className="flex gap-2">
          {saveButton()}
          {websiteUrl ? (
            <div className="flex-1">{websiteButton(true)}</div>
          ) : (
            <Button asChild className="flex-1">
              <a href="#how-to-apply">How to apply</a>
            </Button>
          )}
        </div>
      </div>

      {gate}
    </PageShell>
  );
};

export default OpportunityDetail;
