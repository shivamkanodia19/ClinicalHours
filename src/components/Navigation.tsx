import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import { BookOpen, Clock, Compass, LayoutDashboard, NotebookPen, Table2, Map as MapIcon, Menu, Search, Wrench, Building2 } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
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
import { useUnseenEventCount } from "@/lib/savedAlerts";

/** Small dot on the Applications item when a saved place changed and the student has not seen it yet. */
function TrackerDot() {
  const n = useUnseenEventCount();
  if (n === 0) return null;
  return (
    <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-primary" role="img" aria-label={`${n} new ${n === 1 ? "change" : "changes"} at your saved places`} />
  );
}
import { CommandPalette } from "@/components/CommandPalette";
import { ThemeToggle } from "@/components/ThemeToggle";
import { HelpMenu } from "@/components/tour/HelpMenu";
import { useProductTour } from "@/components/tour/useProductTour";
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
  { name: "Journal", path: "/journal", icon: NotebookPen },
  { name: "Applications", path: "/tracker", icon: Table2 },
  { name: "Hours", path: "/hours", icon: Clock },
  { name: "Tools", path: "/tools", icon: Wrench },
];

const PUBLIC_LINKS: NavItem[] = [
  { name: "Explore", path: "/opportunities", icon: Compass },
  { name: "Map", path: "/map", icon: MapIcon },
  { name: "Hour tracker", path: "/hours", icon: Clock },
  { name: "Tools", path: "/tools", icon: Wrench },
  { name: "Guides", path: "/guides", icon: BookOpen },
];

const HOSPITAL_LINKS: NavItem[] = [{ name: "Hospital dashboard", path: "/hospital-dashboard", icon: Building2 }];

const BOTTOM_TABS: NavItem[] = [
  { name: "Home", path: "/dashboard", icon: LayoutDashboard },
  { name: "Explore", path: "/opportunities", icon: Compass },
  { name: "Hours", path: "/hours", icon: Clock },
  { name: "Applications", path: "/tracker", icon: Table2 },
  { name: "Journal", path: "/journal", icon: NotebookPen },
];

// Product tour anchors (see components/tour/tourSteps.ts).
const DESKTOP_TOUR_ATTR: Record<string, string> = { "/opportunities": "nav-explore", "/hours": "nav-hours" };
const TAB_TOUR_ATTR: Record<string, string> = { "/opportunities": "tab-explore", "/hours": "tab-hours", "/tracker": "tab-tracker" };

function isActivePath(pathname: string, path: string) {
  if (path === "/") return pathname === "/";
  return pathname === path || pathname.startsWith(`${path}/`);
}

function initialsOf(name: string | undefined, email: string | undefined) {
  const source = (name || email || "?").trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

interface NavigationProps {
  /**
   * See-through over a full-bleed hero (home only): no fill or hairline and dark-theme tokens until
   * the page scrolls, then the normal solid bar.
   */
  overlay?: boolean;
}

const Navigation = ({ overlay = false }: NavigationProps) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isGuest, signOut } = useAuth();
  const { member: hospitalMember } = useHospitalMember();
  const { isAdmin } = useAdminCheck();
  const { isPremium } = usePremiumStatus();
  const { startTour } = useProductTour();

  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { resolvedTheme, setTheme } = useTheme();

  const pathname = location.pathname;
  const signedIn = !!user && !isGuest;
  const isHospitalContext = !!hospitalMember;
  const inStudentApp = (signedIn || isGuest) && !isHospitalContext;

  const links = isHospitalContext && signedIn ? HOSPITAL_LINKS : inStudentApp ? STUDENT_LINKS : PUBLIC_LINKS;
  const isAuthOrHome = pathname === "/" || pathname.startsWith("/auth");
  const showBottomTabs = inStudentApp && !isAuthOrHome;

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

  useEffect(() => {
    if (!overlay) return;
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [overlay]);

  const seeThrough = overlay && !scrolled && !menuOpen;

  const handleSignOut = useCallback(async () => {
    trackLogout();
    await signOut();
    navigate("/");
  }, [signOut, navigate]);

  const displayName =
    (user?.user_metadata?.full_name as string | undefined) || (user?.user_metadata?.name as string | undefined);
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:border focus:border-border focus:bg-surface focus:px-3 focus:py-2 focus:text-ui"
      >
        Skip to content
      </a>
      {/* Solid paper bar with a bottom hairline. Over the home hero video it starts see-through and
          borrows the dark-theme tokens so its text stays legible, then turns solid once you scroll. */}
      <header
        className={cn(
          "fixed inset-x-0 top-0 z-50 h-nav border-b transition-[background-color,border-color] duration-200",
          seeThrough ? "dark border-transparent bg-transparent" : "border-border bg-background",
        )}
      >
        <nav aria-label="Primary" className="container relative flex h-full items-center gap-4">
          <Link
            to={inStudentApp ? "/dashboard" : "/"}
            className="flex shrink-0 items-center gap-2.5 rounded-sm text-[1.1875rem] font-semibold tracking-[-0.005em] text-foreground"
            aria-label="ClinicalHours home"
          >
            <img src={logo} alt="" width={28} height={28} className="h-7 w-7 object-contain" decoding="async" />
            <span>ClinicalHours</span>
          </Link>

          {/* Desktop links: plain text, active item gets a 2px primary bar on the header's bottom edge */}
          <ul className="ml-4 hidden h-full items-stretch gap-5 lg:flex">
            {links.map((l) => {
              const active = isActivePath(pathname, l.path);
              return (
                <li key={l.path} className="flex">
                  <Link
                    to={l.path}
                    data-tour={DESKTOP_TOUR_ATTR[l.path]}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "-mb-px flex items-center whitespace-nowrap border-b-2 text-ui font-medium transition-[color,border-color] duration-150",
                      active
                        ? "border-primary text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {l.name}
                    {l.path === "/tracker" && signedIn && <TrackerDot />}
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="ml-auto flex items-center gap-2">
            {/* Search: a plain bordered field that opens the command palette */}
            {!isHospitalContext && (
              <>
                <button
                  type="button"
                  onClick={() => setPaletteOpen(true)}
                  className="hidden h-9 w-56 items-center gap-2 rounded-md border border-input bg-surface px-3 text-ui text-muted-foreground transition-[border-color] duration-150 hover:border-foreground/60 md:flex lg:hidden xl:flex xl:w-64"
                  aria-label="Search hospitals, cities and pages"
                  data-tour="nav-search"
                >
                  <Search className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden />
                  <span className="flex-1 truncate text-left">Search hospitals, cities…</span>
                  <kbd className="hidden rounded-sm border border-border px-1 font-mono text-[11px] leading-4 text-muted-foreground lg:inline">
                    {isMac ? "⌘K" : "Ctrl K"}
                  </kbd>
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 md:hidden lg:inline-flex xl:hidden"
                  onClick={() => setPaletteOpen(true)}
                  aria-label="Search"
                  data-tour="nav-search"
                >
                  <Search strokeWidth={1.75} />
                </Button>
              </>
            )}

            <HelpMenu signedIn={signedIn} hidden={isHospitalContext} />

            <ThemeToggle className="hidden sm:inline-flex" />

            {/* Account */}
            {signedIn ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-border-strong bg-surface text-meta font-semibold text-foreground transition-[border-color] duration-150 hover:border-foreground"
                    aria-label="Account menu"
                  >
                    {initialsOf(displayName, user?.email)}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuLabel className="font-normal">
                    <p className="truncate text-ui font-medium text-foreground">{displayName || "Your account"}</p>
                    <p className="truncate text-meta text-muted-foreground">{user?.email}</p>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {inStudentApp && (
                    <DropdownMenuItem asChild>
                      <Link to="/dashboard">Dashboard</Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem asChild>
                    <Link to="/settings">Settings</Link>
                  </DropdownMenuItem>
                  {!isHospitalContext && (
                    <DropdownMenuItem onSelect={() => window.setTimeout(() => void startTour("account_menu"), 150)}>
                      Take the tour
                    </DropdownMenuItem>
                  )}
                  {inStudentApp && (
                    <DropdownMenuItem asChild>
                      <Link to="/premium">{isPremium ? "Premium" : "Upgrade to Premium"}</Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    onSelect={(e) => {
                      e.preventDefault();
                      setTheme(resolvedTheme === "dark" ? "light" : "dark");
                    }}
                  >
                    {resolvedTheme === "dark" ? "Light theme" : "Dark theme"}
                  </DropdownMenuItem>
                  {isAdmin && (
                    <DropdownMenuItem asChild>
                      <Link to="/admin" className="text-muted-foreground">
                        Admin
                      </Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => void handleSignOut()}>Sign out</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <div className="hidden items-center gap-4 sm:flex">
                {isGuest ? (
                  <span className="hidden text-meta text-muted-foreground md:inline">Browsing as a guest</span>
                ) : (
                  <Link
                    to="/auth"
                    className="whitespace-nowrap text-ui font-medium text-foreground underline-offset-[0.16em] hover:underline"
                  >
                    Sign in
                  </Link>
                )}
                <Button asChild size="sm" className="h-9">
                  <Link to="/auth?mode=signup">Create free account</Link>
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
              <Menu strokeWidth={1.75} />
            </Button>
          </div>
        </nav>
      </header>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-sm">
          <div className="flex h-nav items-center border-b border-border px-6">
            <SheetTitle className="text-h4">Menu</SheetTitle>
            <SheetDescription className="sr-only">Site navigation</SheetDescription>
          </div>
          <nav aria-label="Mobile" className="flex-1 overflow-y-auto px-6 py-4">
            <ul className="divide-y divide-border">
              {links.map((l) => {
                const active = isActivePath(pathname, l.path);
                return (
                  <li key={l.path}>
                    <Link
                      to={l.path}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "block py-3 text-h3 font-semibold transition-colors duration-150",
                        active ? "text-primary" : "text-foreground hover:text-primary",
                      )}
                    >
                      {l.name}
                    </Link>
                  </li>
                );
              })}
              {inStudentApp && (
                <li>
                  <Link
                    to="/guides"
                    aria-current={isActivePath(pathname, "/guides") ? "page" : undefined}
                    className="block py-3 text-h3 font-semibold text-foreground transition-colors duration-150 hover:text-primary"
                  >
                    Guides
                  </Link>
                </li>
              )}
            </ul>
          </nav>
          <div className="space-y-2 border-t border-border p-6">
            <ThemeToggle variant="menu" className="mb-2 px-0" />
            {!isHospitalContext && (
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => {
                  setMenuOpen(false);
                  window.setTimeout(() => void startTour("account_menu"), 250);
                }}
              >
                Take the tour
              </Button>
            )}
            {signedIn ? (
              <>
                <Button asChild variant="secondary" className="w-full">
                  <Link to="/settings">Settings</Link>
                </Button>
                <Button variant="ghost" className="w-full" onClick={() => void handleSignOut()}>
                  Sign out
                </Button>
              </>
            ) : (
              <>
                <Button asChild className="w-full">
                  <Link to="/auth?mode=signup">Create free account</Link>
                </Button>
                {!isGuest && (
                  <Button asChild variant="secondary" className="w-full">
                    <Link to="/auth">Sign in</Link>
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
          className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background md:hidden"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <ul className="grid grid-cols-5">
            {BOTTOM_TABS.map((t) => {
              const active = isActivePath(pathname, t.path);
              return (
                <li key={t.path}>
                  <Link
                    to={t.path}
                    data-tour={TAB_TOUR_ATTR[t.path]}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-[56px] flex-col items-center justify-center gap-1 border-t-2 text-[11px] font-medium transition-colors duration-150",
                      active
                        ? "border-primary text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <t.icon className="h-5 w-5" aria-hidden strokeWidth={1.75} />
                    <span>
                      {t.name}
                      {t.path === "/tracker" && signedIn && <TrackerDot />}
                    </span>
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
