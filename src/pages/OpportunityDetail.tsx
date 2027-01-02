import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ChevronRight, ExternalLink, Mail, Phone } from "lucide-react";
import {
  Callout,
  DataLabel,
  EmptyState,
  PageShell,
  Row,
  RowList,
  SummaryList,
  type SummaryItem,
} from "@/components/layout";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SEO } from "@/components/SEO";
import { isIndexableListing, loadConfirmedListings } from "@/lib/seo/indexable";
import HospitalLogo from "@/components/HospitalLogo";
import { FindApplicationButton } from "@/components/FindApplicationButton";
import { useAccountGate } from "@/components/opportunities/SignInPrompt";
import { ListingNudges } from "@/components/wall/ListingNudges";
import { useSavedOpportunities } from "@/components/opportunities/useSavedOpportunities";
import {
  STATE_NAME_BY_ABBR,
  cleanHours,
  displayName,
  ensureHttps,
  formatLocation,
  humanizeDescription,
  addressWithPlace,
  formatDistance,
  hostOf,
  opportunityPath,
  parseLocation,
  typeLabel,
  requirementsBoilerplate,
} from "@/components/opportunities/opportunityUtils";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePremiumStatus } from "@/hooks/usePremiumStatus";
import { useEmailConfigured } from "@/hooks/useEmailConfigured";
import { signUpAlertHeading } from "@/lib/savedAlerts";
import { applyLink, requirementRows, signedOutCheckHeading } from "@/lib/stickiness/logic";
import { formatShortDate } from "@/lib/tracker/rows";
import { logger } from "@/lib/logger";
import { ListingFirstScreen, type FirstAction } from "@/components/stickiness/ListingFirstScreen";
import { ListingSurvey } from "@/components/stickiness/ListingSurvey";
import { announceFirstAction } from "@/components/onboarding/sheetSignal";
import { trackListing, useListingStatus, useQuestionCount } from "@/lib/stickiness/data";
import { trackOpportunityViewed, trackOutboundApplyClick } from "@/lib/tracking";
import { SITE_URL, absoluteUrl } from "@/lib/site";
import { loadOpenPlaces } from "@/lib/seo/openPlaces";
import { listingAbout, openNearby, typeGuide, type OpenPlace } from "@/lib/seo/listingCopy";
import { slugify } from "@/lib/seo/location";
import { OpenNearbyBlock } from "@/components/seo/SeoParts";
import { cn } from "@/lib/utils";

const ReviewsList = lazy(() => import("@/components/ReviewsList"));
const ReviewForm = lazy(() => import("@/components/ReviewForm"));
const ReminderDialog = lazy(() => import("@/components/ReminderDialog").then((m) => ({ default: m.ReminderDialog })));
const QASection = lazy(() => import("@/components/QASection").then((m) => ({ default: m.QASection })));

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
  state_code?: string | null;
  city?: string | null;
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

// Name the columns. "*" also asks for app_status, and to answer that the view builds a status map of the whole directory
// (about 200 ms of database time per page view instead of 3). The status shown here comes from mcp_get_opportunity.
const DETAIL_COLUMNS =
  "id, name, type, slug, location, address, latitude, longitude, hours_required, acceptance_likelihood, description, requirements, phone, email, website, hospital_id, logo_url, avg_rating, review_count";

function toDetail(row: Record<string, unknown>): DetailOpportunity {
  const num = (v: unknown) => (v == null ? null : Number(v));
  return {
    id: String(row.id),
    name: displayName(String(row.name ?? "")),
    type: String(row.type ?? ""),
    slug: (row.slug as string) ?? null,
    location: String(row.location ?? ""),
    address: (row.address as string) ?? null,
    latitude: num(row.latitude),
    longitude: num(row.longitude),
    hours_required: (row.hours_required as string) ?? null,
    acceptance_likelihood: (row.acceptance_likelihood as string) ?? null,
    description: humanizeDescription(row.description as string | null) || null,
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

function DetailSection({
  id,
  title,
  children,
  className,
  description,
}: {
  id: string;
  title: string;
  children: ReactNode;
  className?: string;
  description?: ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-title`} id={id} className={cn("scroll-mt-24", className)}>
      <h2 id={`${id}-title`} className="font-display text-[1.375rem] font-medium leading-tight tracking-[-0.02em] text-foreground sm:text-h3">
        {title}
      </h2>
      {description && <p className="mt-1 text-ui text-muted-foreground">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function DetailSkeleton() {
  return (
    <div className="mx-auto max-w-page" role="status" aria-label="Loading opportunity">
      <Skeleton className="h-4 w-48" />
      <div className="mt-6 space-y-3">
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-4 w-1/3" />
      </div>
      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-6">
          <Skeleton className="h-32 rounded-lg" />
          <Skeleton className="h-56 rounded-lg" />
        </div>
        <Skeleton className="hidden h-48 rounded-lg lg:block" />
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
  const { configured: emailConfigured } = useEmailConfigured();
  const { ensure, gate } = useAccountGate();
  const saved = useSavedOpportunities("detail", { alwaysUndo: true });

  const [opportunity, setOpportunity] = useState<DetailOpportunity | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [nearby, setNearby] = useState<NearbyOpportunity[] | null>(null);
  const [reviewRefresh, setReviewRefresh] = useState(0);
  // Confirmed-status places from the build (same file the prerender used). null until it loads or when it is missing.
  const [openPlaces, setOpenPlaces] = useState<OpenPlace[] | null>(null);
  useEffect(() => {
    let live = true;
    void loadOpenPlaces().then((v) => live && setOpenPlaces(v));
    return () => {
      live = false;
    };
  }, []);
  // undefined = still loading (keep the prerendered head), null = unknown (index), Set = apply the thin-listing rule.
  const [confirmed, setConfirmed] = useState<Set<string> | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void loadConfirmedListings().then((s) => live && setConfirmed(s));
    return () => {
      live = false;
    };
  }, []);

  // ── Load ───────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    // Opening another place from this page: drop the old one so it never sits under the new URL (and a failed load shows
    // the error). Keep it when the slug only changed from the uuid to its canonical slug.
    setOpportunity((prev) => (prev && (prev.slug === slug || prev.id === slug) ? prev : null));
    (async () => {
      try {
        let { data, error } = await supabase.from("opportunities_with_ratings").select(DETAIL_COLUMNS).eq("slug", slug).maybeSingle();
        if (!data && !error && /^[0-9a-f-]{36}$/i.test(slug)) {
          ({ data, error } = await supabase.from("opportunities_with_ratings").select(DETAIL_COLUMNS).eq("id", slug).maybeSingle());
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
          .select("last_verified_at, verification_source, application_method, seasonality, link_status, state_code, city")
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
  // Same cached request the first screen makes: the apply link and what their page asks of applicants come with the status.
  const listingStatus = useListingStatus(opportunity?.slug);

  // Reviews and questions collapse to one quiet line when the place has neither.
  const [communityOpen, setCommunityOpen] = useState(false);
  const noReviews = opportunity?.review_count === 0;
  const questionCount = useQuestionCount(oppId, noReviews);
  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash === "#community") setCommunityOpen(true);
  }, [oppId]);

  // First thing a visitor taps on the listing, once per place (which button, not who).
  const firstActionFor = useRef<string | null>(null);
  const markFirstAction = (which: FirstAction | "visit_website") => {
    // The compact setup card waits for this (or 20 seconds) before it appears.
    if (which === "save" || which === "tell_me" || which === "ask_check") announceFirstAction();
    if (!oppId || firstActionFor.current === oppId) return;
    firstActionFor.current = oppId;
    trackListing("listing_first_action", { button: which });
  };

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
      const cols = new Map<string, { city: string | null; state_code: string | null }>();
      if (rows.length) {
        const { data: s } = await supabase.from("opportunities").select("id, slug, city, state_code").in("id", rows.map((r) => r.id));
        slugMap = new Map((s ?? []).map((r) => [r.id, r.slug]));
        for (const r of s ?? []) cols.set(r.id, { city: r.city, state_code: r.state_code });
      }
      // The location text can carry an internal import label; the city and state columns are the public fallback.
      for (const r of rows) r.location = formatLocation(r.location, cols.get(r.id)?.state_code, cols.get(r.id)?.city);
      if (cancelled) return;
      setNearby(
        rows.map((r) => ({
          id: r.id,
          name: displayName(r.name),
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
  const fullLocation = formatLocation(opportunity?.location, opportunity?.state_code, opportunity?.city);
  const place = useMemo(() => parseLocation(fullLocation), [fullLocation]);
  const placeLabel = opportunity ? (place.state ? `${place.city}, ${place.state}` : fullLocation) : "";
  const isSaved = oppId ? saved.savedIds.has(oppId) : false;
  const websiteUrl = opportunity?.website ? ensureHttps(opportunity.website) : null;
  const websiteHost = hostOf(opportunity?.website);
  const hours = cleanHours(opportunity?.hours_required);
  const rated = (opportunity?.review_count ?? 0) > 0 && opportunity?.avg_rating != null;

  const handleSave = () => {
    if (!oppId) return;
    markFirstAction("save");
    if (!ensure(isSaved ? "manage saved opportunities" : "save this opportunity", { saveOpportunityId: oppId, trigger: "save" })) return;
    void saved.toggle(oppId);
  };

  // "Tell me when this opens": signed out opens the sign-in prompt (the save is remembered and done after sign-in); signed in saves
  // the place, which turns the opening alert on.
  const requireAccountToSave = () => {
    if (!oppId) return;
    if (!ensure("save this place", { saveOpportunityId: oppId, heading: signUpAlertHeading(emailConfigured), trigger: "tell_me" })) return;
    if (!isSaved) void saved.toggle(oppId);
  };
  const handleTellMe = () => {
    markFirstAction("tell_me");
    requireAccountToSave();
  };

  const onOutbound = (url: string | null | undefined, label: string) => {
    if (oppId) trackOutboundApplyClick(oppId, url, { source: "detail", label });
    if (label === "website" || label === "found_link" || label === "apply_link") markFirstAction("visit_website");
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
        addressLocality: place.city || fullLocation,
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
            title={loadError ? "We couldn't load this place" : "We can't find this listing"}
            description={loadError ? "Check your connection and try again." : "It may have moved, or we took it down because it closed."}
            action={
              <>
                {loadError && (
                  <Button variant="outline" onClick={() => window.location.reload()}>
                    Try again
                  </Button>
                )}
                <Button asChild>
                  <Link to="/opportunities">Search all places</Link>
                </Button>
              </>
            }
          />
        </div>
      </PageShell>
    );
  }

  const stateName = place.state ? STATE_NAME_BY_ABBR[place.state] : null;
  const selfStatus = openPlaces?.find((p) => p.slug === opportunity.slug)?.status ?? null;
  const aboutParas = listingAbout({
    name: opportunity.name,
    type: opportunity.type,
    placeLabel,
    address: opportunity.address,
    hasWebsite: Boolean(websiteUrl),
    hasPhone: Boolean(opportunity.phone),
    status: selfStatus,
  });
  const guide = typeGuide(opportunity.type);
  const openHere = openPlaces
    ? openNearby(openPlaces, { slug: opportunity.slug, citySlug: place.city ? slugify(place.city) : null, stateAbbr: place.state })
    : null;
  const methodLabel = opportunity.application_method ? METHOD_LABEL[opportunity.application_method] : undefined;
  const acceptanceLabel = opportunity.acceptance_likelihood ? ACCEPTANCE_LABEL[opportunity.acceptance_likelihood] : undefined;
  const correctionLink = (
    <Link to="/contact" state={{ topic: "correction", opportunityId: opportunity.id, opportunityName: opportunity.name }} className="link text-meta">
      Suggest a correction
    </Link>
  );

  const facts: SummaryItem[] = [
    { label: "Type", value: typeLabel(opportunity.type) },
    { label: "Address", value: addressWithPlace(opportunity.address, placeLabel) },
    ...(opportunity.phone
      ? [
          {
            label: "Phone",
            value: (
              <a href={`tel:${opportunity.phone}`} className="link tabular-nums" onClick={() => onOutbound(`tel:${opportunity.phone}`, "phone")}>
                {opportunity.phone}
              </a>
            ),
          },
        ]
      : []),
    ...(opportunity.email
      ? [
          {
            label: "Email",
            value: (
              <a href={`mailto:${opportunity.email}`} className="link break-all" onClick={() => onOutbound(`mailto:${opportunity.email}`, "email")}>
                {opportunity.email}
              </a>
            ),
          },
        ]
      : []),
    ...(websiteUrl && websiteHost
      ? [
          {
            label: "Website",
            value: (
              <a href={websiteUrl} target="_blank" rel="noopener noreferrer" className="link break-all" onClick={() => onOutbound(websiteUrl, "website")}>
                {websiteHost}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ),
          },
        ]
      : []),
    // Commitment, openings and how to apply are in the summary box above; not repeated here.
    ...(opportunity.seasonality
      ? [{ label: "Season", value: SEASON_LABEL[opportunity.seasonality] ?? opportunity.seasonality }]
      : []),
  ];

  // "Varies" says nothing; treat it as not listed so the line is either real or absent.
  const hoursKnown = hours && !/^(varies|vary|unknown|tbd|n\/a|none)\b/i.test(hours) ? hours : null;
  const app = listingStatus.data ?? null;
  const reqs = app?.requirements ?? null;
  const reqRows = requirementRows(reqs);
  const reqChecked = reqs?.checked_on ? `, checked ${formatShortDate(reqs.checked_on)}` : "";
  const apply = applyLink(app);
  // Without an application link, a page we read about this place. Never taken from a plain unknown status.
  const volunteerPage = apply ? null : (app?.program_page_url ?? (app && app.status !== "unknown" ? app.source_url : null) ?? null);
  const applyAnchor = (children: ReactNode, url: string, className?: string) => (
    <a href={url} target="_blank" rel="noopener noreferrer" className={className} onClick={() => onOutbound(url, "apply_link")}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
  const linkButton = (label: string, url: string, variant: "default" | "outline" = "default") => (
    <Button asChild variant={variant}>
      {applyAnchor(
        <>
          {label}
          <ExternalLink strokeWidth={1.75} aria-hidden="true" />
        </>,
        url,
      )}
    </Button>
  );

  // What their own page says about time wins over the imported hours field.
  const commitment = [reqs?.hours, reqs?.shift].filter(Boolean).join(". ");
  // Openings now lead the page (ListingFirstScreen), so the box keeps only the two facts that are not there.
  const summary: Array<{ label: string; value: ReactNode }> = [
    {
      label: "Typical commitment",
      value: listingStatus.isLoading ? (
        <Skeleton className="h-5 w-40" />
      ) : commitment ? (
        <>
          {commitment}
          <span className="mt-0.5 block text-meta text-muted-foreground">From their page{reqChecked}.</span>
        </>
      ) : (
        (hoursKnown ?? (listingStatus.isError ? "Couldn't load. Ask the volunteer office." : "Not listed. Ask the volunteer office."))
      ),
    },
    {
      label: "How to apply",
      value: apply
        ? applyAnchor(apply.system ? "Through their health system's page" : "On their application page", apply.url, "link")
        : (methodLabel ?? (websiteHost ? `Start on ${websiteHost}` : "Call or email the volunteer office")),
    },
  ];

  const teenNote = app?.program === "teen_volunteer" ? " This is their teen (high school) program." : "";
  const firstStep: { lead: string; body: string; action?: ReactNode } = apply
    ? apply.system
      ? {
          lead: "Apply through their health system.",
          body: `Its page says it covers every location.${teenNote}`,
          action: linkButton("Open the system page", apply.url),
        }
      : { lead: "Start your application.", body: `The button opens their application page in a new tab.${teenNote}`, action: linkButton("Apply on their site", apply.url) }
    : volunteerPage
      ? {
          lead: "Read their volunteer page.",
          body: "It has their latest dates and steps.",
          action: linkButton("Open their volunteer page", volunteerPage, "outline"),
        }
      : {
          lead: "Find their volunteer or shadowing page.",
          body: websiteUrl
            ? "Start on their website and look for “Volunteer”, “Careers” or “Student programs”."
            : "Search their name with “volunteer”, or call the main line and ask for volunteer services.",
        };
  const applySteps: Array<{ lead: string; body: string; action?: ReactNode }> = [
    firstStep,
    {
      lead: "Contact the volunteer office.",
      body: "Ask what's open, the minimum age, how many hours a week they expect and whether they offer shadowing.",
    },
    {
      lead: "Save it so you don't lose track.",
      body: "Saved places show up on your dashboard, and you can log hours there once you start.",
    },
  ];

  const websiteButton = (full = false) =>
    websiteUrl ? (
      <Button asChild variant="outline" className={cn(full && "w-full")}>
        <a href={websiteUrl} target="_blank" rel="noopener noreferrer" onClick={() => onOutbound(websiteUrl, "website")}>
          Visit website
          <ExternalLink strokeWidth={1.75} aria-hidden="true" />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </Button>
    ) : null;

  const hasTabBar = !!user || isGuest;
  const nearbyRows = (nearby ?? []).slice(0, 5);

  return (
    <PageShell mainClassName="pb-40 sm:pb-24 md:pb-16">
      {seo && confirmed !== undefined && (
        <SEO
          title={seo.title}
          description={seo.description}
          path={canonicalPath}
          jsonLd={seo.jsonLd}
          noindex={
            confirmed !== null &&
            !isIndexableListing({
              confirmedStatus: confirmed.has(opportunity.slug ?? ""),
              reviewCount: opportunity.review_count,
              requirements: opportunity.requirements,
            })
              ? "follow"
              : false
          }
        />
      )}

      <div className="mx-auto max-w-page">
        {/* Breadcrumbs */}
        <nav aria-label="Breadcrumb" className="text-meta text-muted-foreground">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li>
              <Link to="/" className="underline-offset-[0.16em] hover:text-foreground hover:underline">
                Home
              </Link>
            </li>
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <li>
              <Link to="/opportunities" className="underline-offset-[0.16em] hover:text-foreground hover:underline">
                Opportunities
              </Link>
            </li>
            {place.state && stateName && (
              <>
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <li>
                  <Link to={`/opportunities?state=${place.state}`} className="underline-offset-[0.16em] hover:text-foreground hover:underline">
                    {stateName}
                  </Link>
                </li>
              </>
            )}
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <li aria-current="page" className="max-w-[16rem] truncate text-foreground">
              {opportunity.name}
            </li>
          </ol>
        </nav>

        {/* Header */}
        <header className="mt-6 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            {opportunity.logo_url && (
              <HospitalLogo logoUrl={opportunity.logo_url} hospitalName={opportunity.name} size="md" className="mt-1 hidden sm:flex" />
            )}
            <div className="min-w-0 max-w-[60ch]">
              <h1 className="font-display text-[1.875rem] font-medium leading-[1.1] tracking-[-0.022em] text-foreground sm:text-h1">
                {opportunity.name}
              </h1>
              <p className="mt-2 text-ui text-muted-foreground">
                <span className="text-indigo">{typeLabel(opportunity.type)}</span> · {placeLabel}
                {rated && (
                  <>
                    {" · "}
                    <a href="#community" className="tabular-nums underline-offset-[0.16em] hover:text-foreground hover:underline">
                      {opportunity.avg_rating!.toFixed(1)}
                      <span className="sr-only"> out of 5</span> rating from {opportunity.review_count} review
                      {opportunity.review_count === 1 ? "" : "s"}
                    </a>
                  </>
                )}
              </p>
            </div>
          </div>
          <div className="hidden shrink-0 gap-2 sm:flex">{websiteButton()}</div>
        </header>

        <ListingFirstScreen
          key={opportunity.id}
          opportunity={{ id: opportunity.id, slug: opportunity.slug, name: opportunity.name }}
          websiteUrl={websiteUrl}
          phone={opportunity.phone}
          isSaved={isSaved}
          signedIn={!!user}
          hasTabBar={hasTabBar}
          onToggleSave={handleSave}
          savePending={saved.pendingIds.has(opportunity.id)}
          onTellMe={handleTellMe}
          onFirstAction={markFirstAction}
          onRequireAuth={(queued) => void ensure("check this place", { heading: signedOutCheckHeading(queued), trigger: "ask_check" })}
        />

        <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-10 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-12">
          {/* ── Main column ───────────────────────────────────── */}
          <div className="min-w-0 space-y-12">
            {/* Summary box */}
            <dl className="grid gap-4 rounded-lg bg-surface-sunken p-6 sm:grid-cols-2 sm:gap-6">
              {summary.map((row) => (
                <div key={row.label}>
                  <DataLabel as="dt">{row.label}</DataLabel>
                  <dd className="mt-1 text-ui text-foreground">{row.value}</dd>
                </div>
              ))}
            </dl>

            <DetailSection id="about" title={`About ${opportunity.name}`}>
              {opportunity.description ? (
                <p className="max-w-prose whitespace-pre-line text-body text-foreground">{opportunity.description}</p>
              ) : (
                <div className="max-w-prose space-y-3 text-body text-foreground">
                  {aboutParas.slice(0, openPlaces ? 2 : 1).map((t) => (
                    <p key={t}>{t}</p>
                  ))}
                </div>
              )}
            </DetailSection>

            <DetailSection id="details" title="Details">
              <SummaryList items={facts} />
              <p className="mt-3 text-meta text-muted-foreground">Something here out of date? {correctionLink}</p>
              {opportunity.last_verified_at && (
                <p className="mt-1 text-meta text-muted-foreground">
                  Directory details verified{" "}
                  <span className="tabular-nums">
                    {new Date(opportunity.last_verified_at).toLocaleDateString("en-US", { month: "short", year: "numeric" })}
                  </span>
                  .
                </p>
              )}
            </DetailSection>

            <DetailSection id="how-it-works" title={guide.heading}>
              <div className="max-w-prose space-y-3 text-body text-foreground">
                {guide.paragraphs.map((t) => (
                  <p key={t}>{t}</p>
                ))}
              </div>
            </DetailSection>

            {openHere && <OpenNearbyBlock open={openHere} />}

            <DetailSection id="requirements" title="Requirements">
              {opportunity.requirements.length > 0 && (
                <ul className="max-w-prose list-disc space-y-1.5 pl-5 text-body text-foreground marker:text-muted-foreground">
                  {opportunity.requirements.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              )}
              {reqRows.length > 0 ? (
                <div className={cn("max-w-prose", opportunity.requirements.length > 0 && "mt-4")}>
                  <SummaryList items={reqRows} />
                  <p className="mt-3 text-meta text-muted-foreground">
                    Read automatically from their page{reqChecked}. There may be more, so confirm before you apply.{" "}
                    {reqs?.source_url && (
                      <a href={reqs.source_url} target="_blank" rel="noopener noreferrer" className="link">
                        See the page
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    )}
                  </p>
                </div>
              ) : opportunity.requirements.length > 0 ? null : listingStatus.isLoading ? (
                <Skeleton className="h-12 max-w-prose" />
              ) : (
                <p className="max-w-prose text-body text-foreground">
                  {listingStatus.isError
                    ? "We couldn't load their requirements. Check their website before you apply."
                    : requirementsBoilerplate(opportunity.type)}
                </p>
              )}
            </DetailSection>

            <DetailSection id="how-to-apply" title="How to apply">
              {listingStatus.isLoading ? (
                <Skeleton className="h-40 max-w-prose" />
              ) : (
                <ol className="max-w-prose space-y-4">
                  {applySteps.map((step, i) => (
                    <li key={step.lead} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-3">
                      <span
                        className="flex h-7 w-7 items-center justify-center rounded-full border border-border-strong text-ui font-semibold tabular-nums text-foreground"
                        aria-hidden="true"
                      >
                        {i + 1}
                      </span>
                      <div className="pt-0.5">
                        <p className="text-body text-foreground">
                          <span className="font-semibold">{step.lead}</span> <span className="text-muted-foreground">{step.body}</span>
                        </p>
                        {step.action && <div className="mt-3">{step.action}</div>}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              <Callout className="mt-6 max-w-prose">
                Call the volunteer office before you show up. Most sites need you to finish an orientation first.
              </Callout>
              {(opportunity.phone || opportunity.email || websiteUrl) && (
                <div className="mt-6 flex flex-wrap gap-2">
                  {opportunity.phone && (
                    <Button variant="outline" asChild>
                      <a href={`tel:${opportunity.phone}`} onClick={() => onOutbound(`tel:${opportunity.phone}`, "phone")}>
                        <Phone strokeWidth={1.75} aria-hidden="true" />
                        <span className="tabular-nums">Call {opportunity.phone}</span>
                      </a>
                    </Button>
                  )}
                  {opportunity.email && (
                    <Button variant="outline" asChild>
                      <a href={`mailto:${opportunity.email}`} onClick={() => onOutbound(`mailto:${opportunity.email}`, "email")}>
                        <Mail strokeWidth={1.75} aria-hidden="true" />
                        Email them
                      </a>
                    </Button>
                  )}
                </div>
              )}
            </DetailSection>

            {/* One private question at a time, after the main actions and below the fold on a phone. */}
            <ListingSurvey opportunityId={opportunity.id} placeName={opportunity.name} context="listing" />

            {(opportunity.latitude != null || nearbyRows.length > 0) && (
              <DetailSection id="nearby" title="Nearby places">
                {nearby === null && opportunity.latitude != null ? (
                  <RowList aria-label="Loading nearby places">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <li key={i} className="space-y-2 px-4 py-3" aria-hidden="true">
                        <Skeleton className="h-4 w-1/2" />
                        <Skeleton className="h-3 w-1/3" />
                      </li>
                    ))}
                  </RowList>
                ) : nearbyRows.length > 0 ? (
                  <RowList aria-label="Nearby places">
                    {nearbyRows.map((n) => (
                      <Row
                        key={n.id}
                        title={n.name}
                        to={opportunityPath(n)}
                        description={
                          <>
                            <span className="text-indigo">{typeLabel(n.type)}</span> · {n.location}
                            {formatDistance(n.distance) && <> · <span className="tabular-nums">{formatDistance(n.distance)}</span></>}
                          </>
                        }
                      />
                    ))}
                  </RowList>
                ) : (
                  <p className="text-ui text-muted-foreground">We don't have any other listings within 60 miles yet.</p>
                )}
                {place.state && (
                  <p className="mt-3 text-ui">
                    <Link to={`/opportunities?state=${place.state}`} className="link">
                      See all places in {stateName ?? place.state}
                    </Link>
                  </p>
                )}
              </DetailSection>
            )}

            {/* Community: lazy-loaded. A place with no reviews and no questions shows one quiet line until a student opens it. */}
            {opportunity.review_count === 0 && !communityOpen && (questionCount.data ?? 0) === 0 ? (
              <section id="community" aria-label="Reviews and questions" className="scroll-mt-24">
                <p className="text-ui text-muted-foreground">
                  No reviews yet. Volunteered here?{" "}
                  <button type="button" className="link" onClick={() => setCommunityOpen(true)}>
                    Write one.
                  </button>
                </p>
              </section>
            ) : (
            <DetailSection id="community" title="Reviews and questions" description={
                opportunity.review_count > 0
                  ? "From students who've volunteered or shadowed here."
                  : "No reviews yet. Students who've volunteered or shadowed here can add the first one."
              }>
              <LazyMount fallback={<div className="space-y-3"><Skeleton className="h-10 w-full" /><Skeleton className="h-24 w-full" /></div>}>
                <Tabs defaultValue="reviews" className="w-full">
                  <TabsList>
                    <TabsTrigger value="reviews">
                      Reviews{opportunity.review_count > 0 ? <span className="ml-1 tabular-nums">({opportunity.review_count})</span> : ""}
                    </TabsTrigger>
                    <TabsTrigger value="qa">Questions</TabsTrigger>
                  </TabsList>
                  <TabsContent value="reviews" className="mt-6 space-y-6">
                    <ReviewForm opportunityId={opportunity.id} opportunityName={opportunity.name} onReviewSubmitted={handleReviewSubmitted} />
                    <ReviewsList opportunityId={opportunity.id} refreshTrigger={reviewRefresh} />
                  </TabsContent>
                  <TabsContent value="qa" className="mt-6">
                    <QASection opportunityId={opportunity.id} opportunityName={opportunity.name} />
                  </TabsContent>
                </Tabs>
              </LazyMount>
            </DetailSection>
            )}
          </div>

          {/* ── Sidebar ─────────────────────────────────────────── */}
          <aside className="lg:sticky lg:top-[calc(var(--nav-height)+1.5rem)] lg:self-start" aria-labelledby="apply-title">
            <div className="border-t border-border pt-6 lg:border-0 lg:pt-0">
              <h2 id="apply-title" className="font-sans text-h4 font-semibold text-foreground">
                Applying
              </h2>
              <p className="mt-1 text-ui text-muted-foreground">
                {hostOf(apply?.url) || websiteHost
                  ? `Applications happen on ${hostOf(apply?.url) || websiteHost}, not here.`
                  : "You apply by contacting them directly."}
              </p>
              {/* Only "parked" (a for-sale or placeholder page) is reliable enough to warn about; broken and timeout are often false alarms. */}
              {websiteHost && opportunity.link_status === "parked" && (
                <p className="mt-1 text-ui text-muted-foreground">That site looks like a placeholder page. If it does not help, call the volunteer office.</p>
              )}
              <div className="mt-4 flex flex-col gap-2">
                {/* One apply action: "Visit website" when we have their site (phones only: wider screens have it in the header),
                    otherwise the lookup for a direct application link. One reminder control below it. */}
                {websiteUrl ? (
                  <div className="sm:hidden">{websiteButton(true)}</div>
                ) : (
                  <FindApplicationButton
                    key={opportunity.id}
                    opportunityId={opportunity.id}
                    opportunityName={opportunity.name}
                    websiteHint={opportunity.website}
                    isPremium={isPremium}
                    onRequireAuth={() => ensure("find the application link", { trigger: "find_link" })}
                    onOutboundClick={(url) => onOutbound(url, "found_link")}
                  />
                )}
                <Suspense fallback={<Skeleton className="h-10 w-full" />}>
                  <ReminderDialog
                    opportunityId={opportunity.id}
                    opportunityName={opportunity.name}
                    opportunityLocation={opportunity.location}
                    opportunityDescription={opportunity.description || undefined}
                    opportunityWebsite={opportunity.website || undefined}
                    userId={user?.id}
                  />
                </Suspense>
              </div>
            </div>
          </aside>
        </div>
      </div>

      <ListingNudges slug={opportunity.slug ?? slug} />
      {gate}
    </PageShell>
  );
};

export default OpportunityDetail;
