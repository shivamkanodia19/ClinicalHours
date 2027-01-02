import { createContext, useContext, useMemo, useRef, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { trackFeature } from "@/lib/tracking";
import { formatShortDate } from "@/lib/tracker/rows";
import { checkedDay } from "@/lib/checkedDate";
import { NOT_CONFIRMED, PROGRAM_LISTED, PROGRAM_LISTED_LINE, parseRequirements, type ListingRequirements } from "@/lib/stickiness/logic";
import { cn } from "@/lib/utils";
import { tagBase } from "@/components/dashboard/types";

type DirStatus = "accepting" | "opening_soon" | "rolling" | "closed" | "unknown";

interface DirApplication {
  status: DirStatus;
  apply_url: string | null;
  opens_on: string | null;
  closes_on: string | null;
  checked_on: string | null;
  stale: boolean;
  /** facility | system_wide | unverified (see the directory read API). */
  scope: string | null;
  /** The page the status came from. */
  source_url: string | null;
  /** The volunteer office's email, when the crawler read one off their page. Absent until the migration is applied. */
  volunteer_email?: string | null;
  /** Unknown status, but we read their volunteer program page (it never says whether applications are open). */
  program_found?: boolean;
  /** That volunteer program page. */
  program_page_url?: string | null;
  /** Which program the status is about. */
  program?: string | null;
  /** What their page asks of applicants (single-listing reads only). */
  requirements?: ListingRequirements | null;
}

const STATUS_STYLE: Record<DirStatus, { label: string; cls: string }> = {
  accepting: { label: "Accepting", cls: "bg-success-soft text-success" },
  opening_soon: { label: "Opening soon", cls: "bg-info-soft text-info" },
  rolling: { label: "Rolling", cls: "bg-indigo-soft text-indigo" },
  closed: { label: "Closed", cls: "bg-muted text-muted-foreground" },
  unknown: { label: NOT_CONFIRMED, cls: "bg-muted text-muted-foreground" },
};

/** A plain address or nothing: it goes into a mailto: link, so anything else is dropped. */
export function safeEmail(v: unknown): string | null {
  return typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9._%+-]{0,63}@[A-Za-z0-9.-]{1,100}\.[A-Za-z]{2,24}$/.test(v) ? v : null;
}

/** Directory data is treated as data: only whitelisted fields are read, URLs must be http(s). */
function parse(res: unknown): DirApplication | null {
  const root = res as {
    opportunity?: { application?: Record<string, unknown>; programs?: Array<Record<string, unknown>>; volunteer_email?: unknown; links?: Record<string, unknown>; requirements?: unknown };
    application?: Record<string, unknown>;
  } | null;
  const a = root?.opportunity?.application ?? root?.application;
  if (!a || typeof a !== "object") return null;
  const status = (typeof a.status === "string" && a.status in STATUS_STYLE ? a.status : "unknown") as DirStatus;
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const url = str(a.apply_url);
  const src = str(root?.opportunity?.programs?.[0]?.source_url);
  const page = str(root?.opportunity?.links?.volunteer_page);
  return {
    status,
    apply_url: url && /^https?:\/\//i.test(url) ? url : null,
    opens_on: str(a.opens_on),
    closes_on: str(a.closes_on),
    checked_on: checkedDay(a.checked_at, a.checked_on),
    stale: a.stale === true,
    scope: str(a.scope),
    source_url: src && /^https?:\/\//i.test(src) ? src : null,
    volunteer_email: safeEmail(root?.opportunity?.volunteer_email),
    program_found: status === "unknown" && a.program_found === true,
    program_page_url: page && /^https?:\/\//i.test(page) ? page : null,
    program: str(a.program),
    requirements: parseRequirements(root?.opportunity?.requirements),
  };
}

export { parse as parseDirApplication };

type StatusMap = Record<string, DirApplication | null>;
interface BatchState {
  map: StatusMap | undefined;
  isFetching: boolean;
  isError: boolean;
  refetch: () => void;
}
const SLUG_RE = /^[a-z0-9-]{3,120}$/;
const DirectoryStatusContext = createContext<BatchState | null>(null);

/** Loads directory status for every slug in one request (tracker_directory_status, max 200). */
export function DirectoryStatusProvider({ slugs, children }: { slugs: Array<string | null>; children: ReactNode }) {
  // Same slug rule as mcp_get_opportunity; other slugs can't have directory status.
  const key = useMemo(() => [...new Set(slugs.filter((s): s is string => !!s && SLUG_RE.test(s)))].sort(), [slugs]);
  const q = useQuery({
    queryKey: ["directory-status-batch", key],
    enabled: key.length > 0,
    staleTime: 12 * 60 * 1000,
    gcTime: 2 * 60 * 60 * 1000,
    refetchOnWindowFocus: true,
    retry: 1,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<StatusMap> => {
      const { data, error } = await supabase.rpc("tracker_directory_status", { p_slugs: key });
      if (error) throw error;
      const obj = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
      return Object.fromEntries(key.map((s) => [s, parse(obj[s])]));
    },
  });
  // A failed refetch (e.g. after adding a row) keeps the statuses that already loaded.
  const lastGood = useRef<StatusMap | undefined>(undefined);
  if (q.data && !q.isPlaceholderData) lastGood.current = q.data;
  const map = q.data ?? lastGood.current;
  const refetch = q.refetch;
  const value = useMemo(
    () => ({ map, isFetching: q.isFetching, isError: q.isError, refetch: () => void refetch() }),
    [map, q.isFetching, q.isError, refetch],
  );
  return <DirectoryStatusContext.Provider value={value}>{children}</DirectoryStatusContext.Provider>;
}

export function useDirectoryStatus(slug: string | null) {
  const ctx = useContext(DirectoryStatusContext);
  if (!slug || !ctx) return { data: null, isLoading: false, isError: !ctx && !!slug, refetch: () => {} };
  const known = ctx.map && slug in ctx.map;
  return {
    data: known ? ctx.map![slug] : null,
    isLoading: !known && ctx.isFetching,
    isError: !known && !ctx.isFetching && ctx.isError,
    refetch: ctx.refetch,
  };
}

/**
 * Openings line for a listing page: the same tracker_directory_status the dashboard cards use, with its checked date.
 * Renders `fallback` (possibly null) when signed out (the RPC needs a session) or the status is unknown.
 */
export function ListingOpenings({ slug, fallback }: { slug: string | null; fallback: ReactNode }) {
  return (
    <DirectoryStatusProvider slugs={[slug]}>
      <ListingOpeningsInner slug={slug} fallback={fallback} />
    </DirectoryStatusProvider>
  );
}

function ListingOpeningsInner({ slug, fallback }: { slug: string | null; fallback: ReactNode }) {
  const { data, isLoading, isError } = useDirectoryStatus(slug);
  if (isLoading) return <span className="inline-block h-5 w-16 animate-pulse rounded-sm bg-muted" aria-label="Loading status" />;
  if (isError) return <DirectoryStatusChip slug={slug} />;
  if (!data || (data.status === "unknown" && !data.program_found)) return <>{fallback}</>;
  if (data.status === "unknown") return <DirectoryStatusChip slug={slug} />;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <DirectoryStatusChip slug={slug} />
      {data.checked_on && (
        <span className="text-meta text-muted-foreground">
          Checked {formatShortDate(data.checked_on)}
          {data.stale ? " (may be out of date)" : ""}
        </span>
      )}
    </span>
  );
}

export function DirectoryStatusChip({ slug }: { slug: string | null }) {
  const { data, isLoading, isError, refetch } = useDirectoryStatus(slug);
  if (!slug) return <span className="text-muted-foreground" aria-label="No directory status">-</span>;
  if (isLoading) return <span className="inline-block h-5 w-16 animate-pulse rounded-sm bg-muted" aria-label="Loading status" />;
  if (isError) {
    return (
      <span className="text-meta text-muted-foreground">
        Couldn't load the status.{" "}
        <button type="button" className="link" onClick={refetch}>
          Try again
        </button>
      </span>
    );
  }
  if (!data) return <span className="text-meta text-muted-foreground">{NOT_CONFIRMED}</span>;

  if (data.status === "unknown" && data.program_found) {
    return (
      <TooltipProvider delayDuration={150}>
        <span className="inline-flex items-center gap-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={0} className={cn(tagBase, "bg-primary-soft text-primary")}>
                {PROGRAM_LISTED}
              </span>
            </TooltipTrigger>
            <TooltipContent>{PROGRAM_LISTED_LINE}</TooltipContent>
          </Tooltip>
          {data.program_page_url && (
            <a
              href={data.program_page_url}
              target="_blank"
              rel="noopener noreferrer"
              className="link inline-flex items-center gap-0.5 text-meta"
              aria-label="Their volunteer page (opens in a new tab)"
              onClick={() => trackFeature("tracker", "directory_link_clicked")}
            >
              Their page
              <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          )}
        </span>
      </TooltipProvider>
    );
  }

  const s = STATUS_STYLE[data.status];
  const detail =
    data.status === "opening_soon" && data.opens_on
      ? ` ${formatShortDate(data.opens_on)}`
      : data.status === "accepting" && data.closes_on
        ? ` until ${formatShortDate(data.closes_on)}`
        : "";
  const open = data.status === "accepting" || data.status === "rolling" || data.status === "opening_soon";
  const checked = data.checked_on ? `Checked ${formatShortDate(data.checked_on)}${data.stale ? " (may be out of date)" : ""}` : "Not checked yet";

  return (
    <TooltipProvider delayDuration={150}>
      <span className="inline-flex items-center gap-1.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={0} className={cn(tagBase, s.cls, data.stale && "opacity-70")}>
              {s.label}
              {detail}
            </span>
          </TooltipTrigger>
          <TooltipContent>{open && data.scope === "system_wide" ? `Their health system is taking applications. ${checked}` : checked}</TooltipContent>
        </Tooltip>
        {open && data.apply_url && (
          <a
            href={data.apply_url}
            target="_blank"
            rel="noopener noreferrer"
            className="link inline-flex items-center gap-0.5 text-meta"
            aria-label="Apply on the site's own page (opens in a new tab)"
            onClick={() => trackFeature("tracker", "directory_link_clicked")}
          >
            Apply
            <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        )}
      </span>
    </TooltipProvider>
  );
}
