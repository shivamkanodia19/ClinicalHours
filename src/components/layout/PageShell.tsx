import type { ReactNode } from "react";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { SetupStrip } from "@/components/onboarding/SetupStrip";
import { SetupSheet } from "@/components/onboarding/SetupCard";
import { cn } from "@/lib/utils";

interface PageShellProps {
  children: ReactNode;
  /** Render the site footer (default true). */
  footer?: boolean;
  /** Render the top navigation (default true). */
  nav?: boolean;
  /** See-through nav over a full-bleed hero until the page scrolls (home only). */
  navOverlay?: boolean;
  /**
   * Background treatment. The aurora options are retired and render the same flat paper
   * background as "plain". "sunken" uses --surface-sunken (rare: full-page empty states).
   */
  background?: "aurora" | "aurora-subtle" | "plain" | "sunken";
  /** Constrain content to the site container (72rem content width). Default true. */
  contained?: boolean;
  /** Offset content below the fixed nav (default true). */
  offsetNav?: boolean;
  className?: string;
  /** Extra classes for <main>. */
  mainClassName?: string;
}

/**
 * Standard page frame: Navigation + <main> + Footer on the flat paper background.
 * Handles the nav offset (var(--nav-height)), the container gutter and bottom padding for the
 * mobile tab bar.
 */
export function PageShell({
  children,
  footer = true,
  nav = true,
  navOverlay = false,
  background = "plain",
  contained = true,
  offsetNav = true,
  className,
  mainClassName,
}: PageShellProps) {
  return (
    <div
      className={cn(
        "relative isolate flex min-h-dvh flex-col",
        background === "sunken" ? "bg-surface-sunken" : "bg-background",
        className,
      )}
    >
      {nav && <Navigation overlay={navOverlay} />}
      <main
        id="main"
        className={cn(
          "flex-1 pb-24 md:pb-16",
          offsetNav && "pt-[calc(var(--nav-height)+2rem)] md:pt-[calc(var(--nav-height)+3rem)]",
          contained && "container",
          mainClassName,
        )}
      >
        {nav && <SetupStrip />}
        {nav && <SetupSheet />}
        {children}
      </main>
      {footer && <Footer />}
    </div>
  );
}

export default PageShell;
