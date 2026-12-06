import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import logo from "@/assets/logo.png";

export function AuthLogo({ className }: { className?: string }) {
  return (
    <Link
      to="/"
      className={cn("inline-flex items-center gap-3 rounded-md font-sans text-h3 font-semibold tracking-[-0.01em] text-foreground", className)}
    >
      <img src={logo} alt="" width={40} height={40} className="h-10 w-10 object-contain" decoding="async" />
      <span>ClinicalHours</span>
    </Link>
  );
}

interface AuthShellProps {
  children: ReactNode;
  /**
   * Kept for compatibility. Both variants now render the same centered 26rem panel on the paper
   * background (spec 11, Auth). "split" no longer adds a brand photo panel.
   */
  variant?: "split" | "centered";
  backTo?: { to: string; label: string } | null;
  /** Extra classes for the panel (e.g. a wider max-w for the pending-approval page). */
  className?: string;
}

/** Frame for /auth and the account-flow pages (check email, verify, reset, pending). */
export function AuthShell({ children, backTo = { to: "/", label: "Home" }, className }: AuthShellProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="container flex h-nav items-center justify-end">
        {backTo && (
          <Link
            to={backTo.to}
            className="inline-flex items-center gap-1.5 rounded-md text-ui text-muted-foreground transition-[color] duration-150 hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden /> {backTo.label}
          </Link>
        )}
      </header>
      <main id="main" className="flex flex-1 flex-col items-center px-4 pb-12 pt-2 sm:pt-8">
        <AuthLogo className="mb-6" />
        <div className={cn("w-full max-w-auth rounded-lg border border-border bg-surface p-6 sm:p-8", className)}>{children}</div>
      </main>
      <footer className="px-4 pb-6 text-center text-meta text-muted-foreground">
        <Link to="/privacy" className="hover:text-foreground hover:underline">
          Privacy
        </Link>
        <span className="mx-2" aria-hidden>
          ·
        </span>
        <Link to="/terms" className="hover:text-foreground hover:underline">
          Terms
        </Link>
        <span className="mx-2" aria-hidden>
          ·
        </span>
        <Link to="/contact" className="hover:text-foreground hover:underline">
          Help
        </Link>
      </footer>
    </div>
  );
}

/** Small plain status icon above a status heading (no tile). The heading next to it carries the meaning. */
export function AuthStatusIcon({ children, tone = "brand" }: { children: ReactNode; tone?: "brand" | "success" | "warning" | "destructive" }) {
  const toneClass = {
    brand: "text-muted-foreground",
    success: "text-success",
    warning: "text-warning",
    destructive: "text-destructive",
  }[tone];
  return <div className={cn("mx-auto mb-4 flex justify-center [&_svg]:h-7 [&_svg]:w-7 [&_svg]:stroke-[1.75]", toneClass)}>{children}</div>;
}

export default AuthShell;
