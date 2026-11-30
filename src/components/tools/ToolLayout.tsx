import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import { Sparkles } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { Reveal } from "@/components/layout/Reveal";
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

/** Free / Premium / Free + Premium pill. */
export function TierBadge({ tier, className }: { tier: ToolTier; className?: string }) {
  if (tier === "premium") {
    return (
      <Badge variant="premium" className={cn("gap-1", className)}>
        <Sparkles className="h-3 w-3" aria-hidden="true" />
        Premium
      </Badge>
    );
  }
  if (tier === "freemium") {
    return (
      <Badge variant="soft" className={className}>
        Free · Premium extras
      </Badge>
    );
  }
  return (
    <Badge variant="soft" className={className}>
      Free
    </Badge>
  );
}

interface ToolLayoutProps {
  title: string;
  description: ReactNode;
  icon: LucideIcon;
  tier: ToolTier;
  /** Head tags for the page. `path` is also used for the breadcrumb JSON-LD. */
  seo: SEOProps & { path: string };
  /** Right-aligned header actions (buttons). */
  actions?: ReactNode;
  children: ReactNode;
  /** Narrower content column (calculators, single-panel tools). */
  width?: "default" | "narrow";
}

/**
 * Shared frame for every tool page: breadcrumb (Tools / name), icon header with a
 * tier badge, description and optional actions. Content goes in `children`.
 */
export function ToolLayout({ title, description, icon: Icon, tier, seo, actions, children, width = "default" }: ToolLayoutProps) {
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
      <div className={cn("mx-auto w-full", width === "narrow" ? "max-w-5xl" : "max-w-6xl")}>
        <Reveal immediate as="header" className="mb-8 md:mb-10">
          <Breadcrumb className="mb-5">
            <BreadcrumbList>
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

          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <div
                className={cn(
                  "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border shadow-elev-sm",
                  tier === "premium"
                    ? "border-premium/25 bg-premium/10 text-premium"
                    : "border-primary/25 bg-primary/10 text-brand-soft",
                )}
              >
                <Icon className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="mb-2">
                  <TierBadge tier={tier} />
                </div>
                <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-4xl">
                  {title}
                </h1>
                <p className="mt-2 max-w-2xl text-base text-muted-foreground sm:text-lg">{description}</p>
              </div>
            </div>
            {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
          </div>
        </Reveal>

        {children}
      </div>
    </PageShell>
  );
}

/** Bordered surface panel used inside tools. */
export function ToolPanel({
  title,
  description,
  icon: Icon,
  action,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  description?: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("rounded-2xl border border-border bg-card shadow-elev-sm", className)}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-start gap-2.5">
            {Icon && <Icon className="mt-0.5 h-4 w-4 shrink-0 text-brand-soft" aria-hidden="true" />}
            <div className="min-w-0">
              {title && <h2 className="text-sm font-semibold text-foreground">{title}</h2>}
              {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
            </div>
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className={cn("p-5 sm:p-6", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Small stat tile for tool dashboards. */
export function ToolStat({
  icon: Icon,
  label,
  value,
  tone = "default",
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  tone?: "default" | "success" | "warning" | "premium";
}) {
  const toneClass = {
    default: "text-brand-soft bg-primary/10 border-primary/20",
    success: "text-success bg-success/10 border-success/20",
    warning: "text-warning bg-warning/10 border-warning/20",
    premium: "text-premium bg-premium/10 border-premium/20",
  }[tone];
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-elev-sm sm:p-5">
      <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border", toneClass)}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="font-display text-2xl font-semibold tabular-nums text-foreground">{value}</p>
        <p className="truncate text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

export default ToolLayout;
