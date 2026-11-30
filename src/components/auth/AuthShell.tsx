import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Bookmark, Clock, FileText, MapPin } from "lucide-react";
import { AuroraBackground } from "@/components/layout/AuroraBackground";
import { cn } from "@/lib/utils";
import logo from "@/assets/logo.png";

export function AuthLogo({ className }: { className?: string }) {
  return (
    <Link to="/" className={cn("inline-flex items-center gap-2 rounded-lg font-display text-lg tracking-tight text-foreground", className)}>
      <img src={logo} alt="" width={28} height={28} className="h-7 w-7 object-contain" decoding="async" />
      <span>
        <span className="font-medium">Clinical</span>
        <span className="font-bold">Hours</span>
      </span>
    </Link>
  );
}

const VALUE_POINTS = [
  { icon: MapPin, text: "Search hospitals, clinics, hospices and EMT programs near you" },
  { icon: Bookmark, text: "Save opportunities and track where you've applied" },
  { icon: Clock, text: "Log clinical hours and reflections as you go" },
  { icon: FileText, text: "Export an AMCAS-ready activity summary" },
];

function BrandPanel() {
  return (
    <aside className="relative hidden overflow-hidden border-l border-border lg:block" aria-hidden="true">
      {/* Image is scaled from the top-left so its bottom-right corner (artist mark) is cropped. */}
      <img
        src="/media/auth-bg.jpg"
        alt=""
        width={1200}
        height={1800}
        decoding="async"
        fetchPriority="low"
        className="absolute inset-0 h-full w-full origin-top-left scale-[1.15] object-cover"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-background via-background/70 to-background/20" />
      <div className="absolute inset-0 bg-gradient-to-br from-primary/10 via-transparent to-indigo/10 mix-blend-soft-light" />
      <div className="relative flex h-full flex-col justify-end p-10 xl:p-14">
        <p className="eyebrow mb-4">Free for pre-health students</p>
        <h2 className="max-w-md font-display text-3xl font-bold leading-tight tracking-tight text-foreground xl:text-4xl">
          Your clinical experience, organised from first shift to AMCAS.
        </h2>
        <ul className="mt-8 space-y-3.5">
          {VALUE_POINTS.map((p) => (
            <li key={p.text} className="flex items-start gap-3 text-sm text-foreground/85">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-primary/30 bg-primary/15 text-brand-soft">
                <p.icon className="h-3.5 w-3.5" />
              </span>
              {p.text}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}

interface AuthShellProps {
  children: ReactNode;
  /** "split" = form left, brand panel right (lg+). "centered" = single centered card. */
  variant?: "split" | "centered";
  backTo?: { to: string; label: string } | null;
  className?: string;
}

/** Frame for /auth and the account-flow pages (check email, verify, reset, pending). */
export function AuthShell({ children, variant = "split", backTo = { to: "/", label: "Home" }, className }: AuthShellProps) {
  if (variant === "centered") {
    return (
      <div className="relative isolate flex min-h-dvh flex-col bg-background">
        <AuroraBackground />
        <header className="container flex h-nav items-center justify-between">
          <AuthLogo />
          {backTo && (
            <Link to={backTo.to} className="inline-flex items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-4 w-4" aria-hidden /> {backTo.label}
            </Link>
          )}
        </header>
        <main id="main" className="flex flex-1 items-center justify-center px-4 pb-16 pt-6">
          <div className={cn("surface w-full max-w-md rounded-2xl p-6 shadow-elev-lg sm:p-8", className)}>{children}</div>
        </main>
      </div>
    );
  }

  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="relative isolate flex min-h-dvh flex-col">
        <AuroraBackground intensity="subtle" />
        <header className="flex h-nav items-center justify-between px-4 sm:px-8">
          <AuthLogo />
          {backTo && (
            <Link to={backTo.to} className="inline-flex items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-4 w-4" aria-hidden /> {backTo.label}
            </Link>
          )}
        </header>
        <main id="main" className="flex flex-1 items-start justify-center px-4 pb-12 pt-4 sm:items-center sm:px-8">
          <div className={cn("w-full max-w-[400px]", className)}>{children}</div>
        </main>
        <footer className="px-4 pb-6 text-center text-xs text-muted-foreground sm:px-8">
          <Link to="/privacy" className="hover:text-foreground">
            Privacy
          </Link>
          <span className="mx-2" aria-hidden>
            ·
          </span>
          <Link to="/terms" className="hover:text-foreground">
            Terms
          </Link>
          <span className="mx-2" aria-hidden>
            ·
          </span>
          <Link to="/contact" className="hover:text-foreground">
            Help
          </Link>
        </footer>
      </div>
      <BrandPanel />
    </div>
  );
}

/** Icon medallion for status screens. */
export function AuthStatusIcon({ children, tone = "brand" }: { children: ReactNode; tone?: "brand" | "success" | "warning" | "destructive" }) {
  const toneClass = {
    brand: "border-primary/30 bg-primary/10 text-brand-soft",
    success: "border-success/30 bg-success/10 text-success",
    warning: "border-warning/30 bg-warning/10 text-warning",
    destructive: "border-destructive/30 bg-destructive/10 text-destructive",
  }[tone];
  return <div className={cn("mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border", toneClass)}>{children}</div>;
}

export default AuthShell;
