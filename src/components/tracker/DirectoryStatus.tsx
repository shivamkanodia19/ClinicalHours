import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { trackFeature } from "@/lib/tracking";
import { formatShortDate } from "@/lib/tracker/rows";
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
}

const STATUS_STYLE: Record<DirStatus, { label: string; cls: string }> = {
  accepting: { label: "Accepting", cls: "bg-success-soft text-success" },
  opening_soon: { label: "Opening soon", cls: "bg-info-soft text-info" },
  rolling: { label: "Rolling", cls: "bg-indigo-soft text-indigo" },
  closed: { label: "Closed", cls: "bg-muted text-muted-foreground" },
  unknown: { label: "Not confirmed", cls: "bg-muted text-muted-foreground" },
};

/** Directory data is treated as data: only whitelisted fields are read, URLs must be http(s). */
function parse(res: unknown): DirApplication | null {
  const root = res as { opportunity?: { application?: Record<string, unknown> }; application?: Record<string, unknown> } | null;
  const a = root?.opportunity?.application ?? root?.application;
  if (!a || typeof a !== "object") return null;
  const status = (typeof a.status === "string" && a.status in STATUS_STYLE ? a.status : "unknown") as DirStatus;
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const url = str(a.apply_url);
  return {
    status,
    apply_url: url && /^https?:\/\//i.test(url) ? url : null,
    opens_on: str(a.opens_on),
    closes_on: str(a.closes_on),
    checked_on: str(a.checked_on),
    stale: a.stale === true,
  };
}

export function useDirectoryStatus(slug: string | null) {
  return useQuery({
    queryKey: ["directory-status", slug],
    enabled: !!slug,
    staleTime: 60 * 60 * 1000,
    gcTime: 2 * 60 * 60 * 1000,
    retry: 1,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("mcp_get_opportunity", { p_slug: slug as string });
      if (error) throw error;
      return parse(data);
    },
  });
}

export function DirectoryStatusChip({ slug }: { slug: string | null }) {
  const { data, isLoading, isError } = useDirectoryStatus(slug);
  if (!slug) return <span className="text-muted-foreground" aria-label="No directory status">-</span>;
  if (isLoading) return <span className="inline-block h-5 w-16 animate-pulse rounded-sm bg-muted" aria-label="Loading status" />;
  if (isError || !data) return <span className="text-meta text-muted-foreground">Unavailable</span>;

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
          <TooltipContent>{checked}</TooltipContent>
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
