import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { SEO, type SEOProps } from "@/components/SEO";
import { Badge } from "@/components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { cn } from "@/lib/utils";
import { absoluteUrl } from "@/lib/site";
import type { ToolTier } from "./tools";

/**
 * Tier tag. Only Premium gets a tag: free is the default and doesn't need one
 * (spec 6.7: a tag only when it says something that isn't the default).
 */
export function TierBadge({ tier, className }: { tier: ToolTier; className?: string }) {
  if (tier !== "premium") return null;
  return (
    <Badge variant="premium" className={cn("font-sans text-[0.8125rem] leading-[1.45]", className)}>
      Premium
    </Badge>
  );
}

interface ToolLayoutProps {
  title: string;
  description: ReactNode;
  /** Kept for API compatibility. Paper Ledger has no icon above headings, so it isn't rendered. */
  icon?: LucideIcon;
  tier: ToolTier;
  /** Head tags for the page. `path` is also used for the breadcrumb JSON-LD. */
  seo: SEOProps & { path: string };
  /** Right-aligned header actions (one primary at most). */
  actions?: ReactNode;
  children: ReactNode;
  /** Narrower content column (calculators, single-panel tools). */
  width?: "default" | "narrow";
}

/**
 * Shared frame for every tool page: breadcrumb (Tools / name) with a Premium tag when it applies,
 * a serif PageHeader, then the tool's work surface in `children`.
 */
export function ToolLayout({ title, description, tier, seo, actions, children, width = "default" }: ToolLayoutProps) {
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Tools", item: absoluteUrl("/tools") },
      { "@type": "ListItem", position: 2, name: title, item: absoluteUrl(seo.path) },
    ],
  };

  return (
    <PageShell>
      <SEO {...seo} jsonLd={seo.noindex ? seo.jsonLd : [breadcrumbLd, ...(seo.jsonLd ?? [])]} />
      <div className={cn("mx-auto w-full", width === "narrow" ? "max-w-5xl" : "max-w-page")}>
        <PageHeader
          breadcrumbs={
            <div className="flex flex-wrap items-center gap-3">
              <Breadcrumb>
                <BreadcrumbList className="text-meta">
                  <BreadcrumbItem>
                    <BreadcrumbLink asChild>
                      <Link to="/tools">Tools</Link>
                    </BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem>
                    <BreadcrumbPage>{title}</BreadcrumbPage>
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>
              <TierBadge tier={tier} />
            </div>
          }
          title={title}
          description={description}
          actions={actions}
        />

        {children}
      </div>
    </PageShell>
  );
}

/**
 * Bordered work surface used inside tools: white panel, 1px border, 8px radius, no shadow.
 * Optional header row with a Hanken title, one meta line and a right-side action.
 */
export function ToolPanel({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  description?: ReactNode;
  /** Kept for API compatibility; not rendered. */
  icon?: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("rounded-lg border border-border bg-surface", className)}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
          <div className="min-w-0">
            {title && <h2 className="font-sans text-h4 font-semibold text-foreground">{title}</h2>}
            {description && <p className="mt-0.5 text-meta text-muted-foreground">{description}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className={cn("p-4 sm:p-6", bodyClassName)}>{children}</div>
    </section>
  );
}

export default ToolLayout;
