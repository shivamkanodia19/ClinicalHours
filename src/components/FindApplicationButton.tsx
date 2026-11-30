import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, CheckCircle, ExternalLink, HelpCircle, Loader2, Lock, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { canUseDirectLinkToday, recordDirectLinkUse } from "@/lib/directLinkQuota";
import { cn } from "@/lib/utils";

interface LinkResult {
  url: string;
  confidence: "high" | "medium" | "low";
  label: string;
  note?: string;
}

// Module-level cache: persists across renders and remounts.
const cache = new Map<string, { links: LinkResult[]; timestamp: number }>();
const CACHE_TTL_MS = 10 * 60 * 1000;

function getCached(id: string): LinkResult[] | null {
  const entry = cache.get(id);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
    cache.delete(id);
    return null;
  }
  return entry.links;
}

function ConfidenceIcon({ confidence }: { confidence: LinkResult["confidence"] }) {
  if (confidence === "high") return <CheckCircle className="h-3.5 w-3.5 shrink-0 text-success" aria-label="High confidence" />;
  if (confidence === "medium") return <AlertCircle className="h-3.5 w-3.5 shrink-0 text-warning" aria-label="Medium confidence" />;
  return <HelpCircle className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Low confidence" />;
}

type Status = "idle" | "loading" | "done" | "error" | "empty" | "auth-required" | "premium-required";

/**
 * Looks up a direct volunteer-application link for an organization (edge function
 * `find-application-link`, daily quota for free users).
 */
export function FindApplicationButton({
  opportunityId,
  opportunityName,
  websiteHint,
  isPremium,
  label = "Find application link",
  className,
  onRequireAuth,
  onOutboundClick,
}: {
  opportunityId: string;
  opportunityName: string;
  websiteHint?: string | null;
  isPremium: boolean;
  /** @deprecated kept for older callers; renders the standard variant. */
  compact?: boolean;
  label?: string;
  className?: string;
  /** Return false to stop the lookup (e.g. open a sign-in prompt for anonymous visitors). */
  onRequireAuth?: () => boolean;
  /** Fired when the student opens a found link. */
  onOutboundClick?: (url: string) => void;
}) {
  const [status, setStatus] = useState<Status>(() => (getCached(opportunityId) !== null ? "done" : "idle"));
  const [links, setLinks] = useState<LinkResult[]>(() => getCached(opportunityId) ?? []);
  const canUseToday = canUseDirectLinkToday(isPremium);
  const base = cn("w-full justify-center gap-1.5", className);

  if (!isPremium && !canUseToday && status !== "done") {
    return (
      <Button variant="outline" asChild className={base}>
        <Link to="/premium/purchase">
          <Lock className="h-4 w-4" />
          Daily link lookups used. Upgrade for more
        </Link>
      </Button>
    );
  }

  const handleSearch = async () => {
    if (onRequireAuth && !onRequireAuth()) return;
    if (!canUseDirectLinkToday(isPremium)) {
      setStatus("idle");
      return;
    }
    setStatus("loading");
    try {
      const { data, error } = await supabase.functions.invoke("find-application-link", {
        body: { organizationName: opportunityName, ...(websiteHint ? { websiteHint } : {}) },
      });
      if (error) {
        const code = (error as { context?: { status?: number } }).context?.status;
        if (code === 401) return setStatus("auth-required");
        if (code === 403) return setStatus("premium-required");
        throw error;
      }
      const result = data as { links: LinkResult[] };
      cache.set(opportunityId, { links: result.links, timestamp: Date.now() });
      setLinks(result.links);
      setStatus(result.links.length > 0 ? "done" : "empty");
      if (result.links.length > 0) recordDirectLinkUse(isPremium);
    } catch {
      setStatus("error");
    }
  };

  if (status === "auth-required") {
    return (
      <Button variant="outline" asChild className={base}>
        <Link to={`/auth?redirect=${encodeURIComponent(window.location.pathname)}`}>
          <Lock className="h-4 w-4" />
          Sign in to find the application
        </Link>
      </Button>
    );
  }
  if (status === "premium-required") {
    return (
      <Button variant="outline" asChild className={cn(base, "border-premium/30 text-premium")}>
        <Link to="/premium/purchase">
          <Lock className="h-4 w-4" />
          Premium required
        </Link>
      </Button>
    );
  }
  if (status === "idle") {
    return (
      <Button variant="outline" onClick={handleSearch} className={base}>
        <Search className="h-4 w-4" />
        {label}
      </Button>
    );
  }
  if (status === "loading") {
    return (
      <Button variant="outline" disabled className={base}>
        <Loader2 className="h-4 w-4 animate-spin" />
        Searching…
      </Button>
    );
  }
  if (status === "error") {
    return (
      <Button variant="outline" onClick={handleSearch} className={cn(base, "border-destructive/40 text-destructive")}>
        Lookup failed. Try again
      </Button>
    );
  }
  if (status === "empty") {
    return <p className="px-1 text-center text-sm text-muted-foreground">No direct application link found.</p>;
  }

  const top = links[0];
  return (
    <a
      href={top.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => onOutboundClick?.(top.url)}
      className={cn(
        "flex min-w-0 items-center gap-2 rounded-[0.625rem] border border-border-strong bg-surface-raised px-3 py-2 text-sm text-foreground transition-colors hover:bg-surface-overlay focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
      title={top.label}
    >
      <ConfidenceIcon confidence={top.confidence} />
      <span className="line-clamp-2 min-w-0 flex-1 break-words">{top.label}</span>
      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
    </a>
  );
}
