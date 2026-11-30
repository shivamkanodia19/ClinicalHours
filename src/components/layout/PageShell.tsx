import type { ReactNode } from "react";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { cn } from "@/lib/utils";
import { AuroraBackground } from "./AuroraBackground";

interface PageShellProps {
  children: ReactNode;
  /** Render the site footer (default true). */
  footer?: boolean;
  /** Render the top navigation (default true). */
  nav?: boolean;
  /** Background treatment (default "aurora-subtle"). */
  background?: "aurora" | "aurora-subtle" | "plain";
  /** Constrain content to the site container (default true). Set false for full-bleed pages. */
  contained?: boolean;
  /** Offset content below the fixed nav (default true). Set false for heroes that sit under a transparent nav. */
  offsetNav?: boolean;
  className?: string;
  /** Extra classes for <main>. */
  mainClassName?: string;
}

/**
 * Standard page frame: Navigation + <main> + Footer over the ink/aurora background.
 * Handles nav offset (var(--nav-height)), the container gutter and bottom padding for
 * the mobile tab bar.
 */
export function PageShell({
  children,
  footer = true,
  nav = true,
  background = "aurora-subtle",
  contained = true,
  offsetNav = true,
  className,
  mainClassName,
}: PageShellProps) {
  return (
    <div className={cn("relative isolate flex min-h-dvh flex-col bg-background", className)}>
      {background !== "plain" && (
        <AuroraBackground intensity={background === "aurora" ? "default" : "subtle"} />
      )}
      {nav && <Navigation />}
      <main
        id="main"
        className={cn(
          "flex-1 pb-24 md:pb-16",
          offsetNav && "pt-[calc(var(--nav-height)+1.5rem)] md:pt-[calc(var(--nav-height)+2.5rem)]",
          contained && "container",
          mainClassName,
        )}
      >
        {children}
      </main>
      {footer && <Footer />}
    </div>
  );
}

export default PageShell;
