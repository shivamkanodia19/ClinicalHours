import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  BookOpen,
  Clock,
  Compass,
  FileText,
  LayoutDashboard,
  LogIn,
  LogOut,
  Map as MapIcon,
  Menu,
  Search,
  Settings as SettingsIcon,
  ShieldCheck,
  Sparkles,
  Wrench,
  Building2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useAuth } from "@/hooks/useAuth";
import { useHospitalMember } from "@/hooks/useHospitalMember";
import { useAdminCheck } from "@/hooks/useAdminCheck";
import { usePremiumStatus } from "@/hooks/usePremiumStatus";
import { trackLogout } from "@/lib/tracking";
import { cn } from "@/lib/utils";
import { CommandPalette } from "@/components/CommandPalette";
import logo from "@/assets/logo.png";

interface NavItem {
  name: string;
  path: string;
  icon: LucideIcon;
}

const STUDENT_LINKS: NavItem[] = [
  { name: "Dashboard", path: "/dashboard", icon: LayoutDashboard },
  { name: "Explore", path: "/opportunities", icon: Compass },
  { name: "Map", path: "/map", icon: MapIcon },
  { name: "Hour tracker", path: "/hours", icon: Clock },
  { name: "Applications", path: "/my-applications", icon: FileText },
  { name: "Tools", path: "/tools", icon: Wrench },
];

const PUBLIC_LINKS: NavItem[] = [
  { name: "Explore", path: "/opportunities", icon: Compass },
  { name: "Map", path: "/map", icon: MapIcon },
  { name: "Hour tracker", path: "/hours", icon: Clock },
  { name: "Tools", path: "/tools", icon: Wrench },
  { name: "Guides", path: "/guides", icon: BookOpen },
];

const HOSPITAL_LINKS: NavItem[] = [{ name: "Admin", path: "/hospital-dashboard", icon: Building2 }];

const BOTTOM_TABS: NavItem[] = [
  { name: "Home", path: "/dashboard", icon: LayoutDashboard },
  { name: "Explore", path: "/opportunities", icon: Compass },
  { name: "Hours", path: "/hours", icon: Clock },
  { name: "Applications", path: "/my-applications", icon: FileText },
];

/** Pages whose hero sits under the nav: start transparent, fade to glass on scroll. */
const TRANSPARENT_AT_TOP = new Set(["/"]);

function isActivePath(pathname: string, path: string) {
  if (path === "/") return pathname === "/";
  return pathname === path || pathname.startsWith(`${path}/`);
}

function initialsOf(name: string | undefined, email: string | undefined) {
  const source = (name || email || "?").trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

const Navigation = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isGuest, signOut } = useAuth();
  const { member: hospitalMember } = useHospitalMember();
  const { isAdmin } = useAdminCheck();
  const { isPremium } = usePremiumStatus();

  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const pathname = location.pathname;
  const transparentAtTop = TRANSPARENT_AT_TOP.has(pathname);
  const signedIn = !!user && !isGuest;
  const isHospitalContext = !!hospitalMember;
  const inStudentApp = (signedIn || isGuest) && !isHospitalContext;

  const links = isHospitalContext && signedIn ? HOSPITAL_LINKS : inStudentApp ? STUDENT_LINKS : PUBLIC_LINKS;
  const isAuthOrHome = pathname === "/" || pathname.startsWith("/auth");
  const showBottomTabs = inStudentApp && !isAuthOrHome;

  // Scroll state (rAF throttled, passive). Only matters on transparent pages.
  useEffect(() => {
    if (!transparentAtTop) return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        setScrolled(window.scrollY > 24);
        raf = 0;
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [transparentAtTop]);

  // ⌘K / Ctrl+K opens the palette.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const handleSignOut = useCallback(async () => {
    trackLogout();
    await signOut();
    navigate("/");
  }, [signOut, navigate]);

  const solid = !transparentAtTop || scrolled || menuOpen;
  const displayName =
    (user?.user_metadata?.full_name as string | undefined) || (user?.user_metadata?.name as string | undefined);
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-surface-overlay focus:px-3 focus:py-2 focus:text-sm"
      >
        Skip to content
      </a>
      <header className="fixed inset-x-0 top-0 z-50 h-nav">
        {/* Background layer fades in; height never changes, so no layout jump. */}
        <div
          aria-hidden="true"
          className={cn(
            "glass absolute inset-0 border-b transition-opacity duration-300 ease-out motion-reduce:transition-none",
            solid ? "opacity-100" : "opacity-0",
          )}
        />
        <nav aria-label="Primary" className="container relative flex h-full items-center gap-3">
          <Link
            to={inStudentApp ? "/dashboard" : "/"}
            className="flex shrink-0 items-center gap-2 rounded-lg font-display text-[1.05rem] tracking-tight text-foreground"
            aria-label="ClinicalHours home"
          >
            <img src={logo} alt="" width={28} height={28} className="h-7 w-7 object-contain" decoding="async" />
            <span>
              <span className="font-medium">Clinical</span>
              <span className="font-bold">Hours</span>
            </span>
          </Link>

          {/* Desktop links */}
          <ul className="ml-4 hidden items-center gap-0.5 lg:flex">
            {links.map((l) => {
              const active = isActivePath(pathname, l.path);
              return (
                <li key={l.path}>
                  <Link
                    to={l.path}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                      active
                        ? "bg-surface-overlay/70 text-foreground"
                        : "text-muted-foreground hover:bg-surface-raised/60 hover:text-foreground",
                    )}
                  >
                    {l.name}
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="ml-auto flex items-center gap-1.5">
            {/* Search */}
            {!isHospitalContext && (
              <>
                <button
                  type="button"
                  onClick={() => setPaletteOpen(true)}
                  className="hidden h-9 w-56 items-center gap-2 rounded-[0.625rem] border border-border bg-surface/70 px-3 text-sm text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground md:flex xl:w-64"
                  aria-label="Search pages and opportunities"
                >
                  <Search className="h-4 w-4" aria-hidden />
                  <span className="flex-1 text-left">Search…</span>
                  <kbd className="rounded border border-border-strong bg-surface-raised px-1.5 py-0.5 font-sans text-[11px]">
                    {isMac ? "⌘" : "Ctrl"} K
                  </kbd>
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 md:hidden"
                  onClick={() => setPaletteOpen(true)}
                  aria-label="Search"
                >
                  <Search className="h-[18px] w-[18px]" />
                </Button>
              </>
            )}

            {/* Account */}
            {signedIn ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-border-strong bg-surface-raised text-xs font-semibold text-foreground transition-colors hover:border-primary/50"
                    aria-label="Account menu"
                  >
                    {initialsOf(displayName, user?.email)}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuLabel className="font-normal">
                    <p className="truncate text-sm font-medium text-foreground">{displayName || "Your account"}</p>
                    <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {inStudentApp && (
                    <DropdownMenuItem asChild>
                      <Link to="/dashboard">
                        <LayoutDashboard className="mr-2 h-4 w-4" /> Dashboard
                      </Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem asChild>
                    <Link to="/settings">
                      <SettingsIcon className="mr-2 h-4 w-4" /> Settings
                    </Link>
                  </DropdownMenuItem>
                  {inStudentApp && (
                    <DropdownMenuItem asChild>
                      <Link to="/premium">
                        <Sparkles className="mr-2 h-4 w-4 text-premium" />
                        {isPremium ? "Premium" : "Upgrade to Premium"}
                      </Link>
                    </DropdownMenuItem>
                  )}
                  {isAdmin && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Admin</DropdownMenuLabel>
                      <DropdownMenuItem asChild>
                        <Link to="/analytics">
                          <BarChart3 className="mr-2 h-4 w-4" /> Analytics
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link to="/admin/ops">
                          <ShieldCheck className="mr-2 h-4 w-4" /> Ops console
                        </Link>
                      </DropdownMenuItem>
                    </>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => void handleSignOut()}>
                    <LogOut className="mr-2 h-4 w-4" /> Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <div className="hidden items-center gap-1.5 sm:flex">
                {isGuest ? (
                  <Badge variant="outline" className="mr-1 hidden md:inline-flex">
                    Guest
                  </Badge>
                ) : (
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/auth">Sign in</Link>
                  </Button>
                )}
                <Button asChild size="sm">
                  <Link to="/auth?mode=signup">{isGuest ? "Create account" : "Get started"}</Link>
                </Button>
              </div>
            )}

            {/* Mobile / tablet menu */}
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 lg:hidden"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
              aria-expanded={menuOpen}
            >
              <Menu className="h-5 w-5" />
            </Button>
          </div>
        </nav>
      </header>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="right" className="flex w-[min(86vw,340px)] flex-col gap-0 p-0">
          <div className="border-b border-border px-5 py-4">
            <SheetTitle className="text-base">Menu</SheetTitle>
            <SheetDescription className="sr-only">Site navigation</SheetDescription>
          </div>
          <nav aria-label="Mobile" className="flex-1 overflow-y-auto px-3 py-3">
            <ul className="space-y-0.5">
              {links.map((l) => {
                const active = isActivePath(pathname, l.path);
                return (
                  <li key={l.path}>
                    <Link
                      to={l.path}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] font-medium transition-colors",
                        active
                          ? "bg-surface-overlay text-foreground"
                          : "text-muted-foreground hover:bg-surface-raised hover:text-foreground",
                      )}
                    >
                      <l.icon className="h-[18px] w-[18px]" aria-hidden />
                      {l.name}
                    </Link>
                  </li>
                );
              })}
              {inStudentApp && (
                <li>
                  <Link
                    to="/guides"
                    className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] font-medium text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground"
                  >
                    <BookOpen className="h-[18px] w-[18px]" aria-hidden />
                    Guides
                  </Link>
                </li>
              )}
            </ul>

            {isAdmin && (
              <>
                <p className="mb-1 mt-5 px-3 text-xs font-medium text-muted-foreground">Admin</p>
                <ul className="space-y-0.5">
                  <li>
                    <Link
                      to="/analytics"
                      className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] text-muted-foreground hover:bg-surface-raised hover:text-foreground"
                    >
                      <BarChart3 className="h-[18px] w-[18px]" aria-hidden /> Analytics
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/admin/ops"
                      className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] text-muted-foreground hover:bg-surface-raised hover:text-foreground"
                    >
                      <ShieldCheck className="h-[18px] w-[18px]" aria-hidden /> Ops console
                    </Link>
                  </li>
                </ul>
              </>
            )}
          </nav>
          <div className="space-y-2 border-t border-border p-4">
            {signedIn ? (
              <>
                <Button asChild variant="outline" className="w-full justify-start">
                  <Link to="/settings">
                    <SettingsIcon className="mr-2 h-4 w-4" /> Settings
                  </Link>
                </Button>
                <Button variant="ghost" className="w-full justify-start" onClick={() => void handleSignOut()}>
                  <LogOut className="mr-2 h-4 w-4" /> Sign out
                </Button>
              </>
            ) : (
              <>
                <Button asChild className="w-full">
                  <Link to="/auth?mode=signup">{isGuest ? "Create free account" : "Get started free"}</Link>
                </Button>
                {!isGuest && (
                  <Button asChild variant="outline" className="w-full">
                    <Link to="/auth">
                      <LogIn className="mr-2 h-4 w-4" /> Sign in
                    </Link>
                  </Button>
                )}
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {showBottomTabs && (
        <nav
          aria-label="App"
          className="glass fixed inset-x-0 bottom-0 z-40 border-t md:hidden"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <ul className="grid grid-cols-4">
            {BOTTOM_TABS.map((t) => {
              const active = isActivePath(pathname, t.path);
              return (
                <li key={t.path}>
                  <Link
                    to={t.path}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-[56px] flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                      active ? "text-brand-soft" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <t.icon className="h-5 w-5" aria-hidden strokeWidth={active ? 2.25 : 1.75} />
                    {t.name}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} inApp={inStudentApp} />
    </>
  );
};

export default Navigation;
