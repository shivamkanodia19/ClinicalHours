import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  BookOpen,
  Building2,
  Calculator,
  Clock,
  Compass,
  FileText,
  NotebookPen,
  Table2,
  LayoutDashboard,
  Map as MapIcon,
  PenLine,
  Search,
  Settings as SettingsIcon,
  Sparkles,
  Wrench,
} from "lucide-react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useDebounce } from "@/hooks/useDebounce";
import { trackOpportunitySearch } from "@/lib/tracking";
import { nameSearchFilter, rankByMatch } from "@/lib/searchMatch";

interface PageEntry {
  label: string;
  path: string;
  icon: LucideIcon;
  keywords?: string;
  /** Only show to signed-in students / guests. */
  app?: boolean;
}

const PAGES: PageEntry[] = [
  { label: "Dashboard", path: "/dashboard", icon: LayoutDashboard, keywords: "home tracker overview", app: true },
  { label: "Explore opportunities", path: "/opportunities", icon: Compass, keywords: "search volunteer shadowing hospital clinic" },
  { label: "Map", path: "/map", icon: MapIcon, keywords: "nearby location" },
  { label: "Hour tracker", path: "/hours", icon: Clock, keywords: "log hours export" },
  { label: "Journal", path: "/journal", icon: NotebookPen, keywords: "write entries reflections import export amcas", app: true },
  { label: "Application tracker", path: "/tracker", icon: Table2, keywords: "applications spreadsheet status applied deadlines follow up", app: true },
  { label: "Application kit", path: "/kit", icon: FileText, keywords: "print summary one page hours sites contacts", app: true },
  { label: "Tools", path: "/tools", icon: Wrench, keywords: "calculator amcas" },
  { label: "Guides", path: "/guides", icon: BookOpen, keywords: "learn how to" },
  { label: "Application cost calculator", path: "/costs", icon: Calculator, keywords: "aamc fees" },
  { label: "AMCAS activity writer (MD applicants)", path: "/amcas", icon: PenLine, keywords: "description work activities" },
  { label: "Premium", path: "/premium", icon: Sparkles, keywords: "upgrade plan" },
  { label: "Settings", path: "/settings", icon: SettingsIcon, keywords: "profile account", app: true },
];

interface OppResult {
  id: string;
  name: string;
  slug: string | null;
  location: string | null;
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Signed-in user or guest: show app pages. */
  inApp: boolean;
}

/**
 * ⌘K palette: jump to pages, or search opportunities by name.
 * Free-text search routes to /opportunities?q=…
 */
export function CommandPalette({ open, onOpenChange, inApp }: CommandPaletteProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const debounced = useDebounce(query, 200);
  const [results, setResults] = useState<OppResult[]>([]);
  const [searching, setSearching] = useState(false);

  // Reset when closed so it opens fresh.
  useEffect(() => {
    if (!open) {
      setQuery("");
      setResults([]);
    }
  }, [open]);

  useEffect(() => {
    const q = debounced.trim();
    if (!open || q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    // Same word-start rule as the full list ("osu" must start a word), name only.
    const filter = nameSearchFilter(q);
    let query = supabase.from("opportunities").select("id, name, slug, location");
    if (filter) query = query.or(filter);
    query
      .order("name")
      .limit(30)
      .then(({ data }) => {
        if (cancelled) return;
        const rows = (data as OppResult[] | null) ?? [];
        // Name-start matches first, and one row per name + location (the directory has repeats).
        const seen = new Set<string>();
        const unique = rankByMatch(rows, q).filter((r) => {
          const k = `${r.name}|${r.location}`.toLowerCase();
          return seen.has(k) ? false : (seen.add(k), true);
        });
        setResults(unique.slice(0, 6));
        setSearching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, open]);

  const pages = useMemo(() => {
    const q = query.trim().toLowerCase();
    const visible = PAGES.filter((p) => inApp || !p.app);
    if (!q) return visible;
    return visible.filter((p) => `${p.label} ${p.keywords ?? ""}`.toLowerCase().includes(q));
  }, [query, inApp]);

  const go = (path: string) => {
    onOpenChange(false);
    navigate(path);
  };

  const searchAll = () => {
    const q = query.trim();
    if (!q) return go("/opportunities");
    trackOpportunitySearch(q, results.length, { source: "command_palette" });
    go(`/opportunities?q=${encodeURIComponent(q)}`);
  };

  const trimmed = query.trim();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[12vh] max-w-xl translate-y-0 gap-0 overflow-hidden p-0 data-[state=closed]:slide-out-to-top-[2%] data-[state=open]:slide-in-from-top-[2%] sm:p-0 [&>button]:hidden">
        <DialogTitle className="sr-only">Search ClinicalHours</DialogTitle>
        <DialogDescription className="sr-only">Jump to a page or search clinical opportunities by name.</DialogDescription>
        <Command
          shouldFilter={false}
          className="bg-transparent [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:text-meta [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-input-wrapper]]:border-border [&_[cmdk-input]]:h-12 [&_[cmdk-item]]:gap-0 [&_[cmdk-item]]:rounded-md [&_[cmdk-item]]:px-2.5 [&_[cmdk-item]]:py-2.5 [&_[cmdk-item][data-selected=true]]:bg-accent [&_[cmdk-item]_svg]:h-4 [&_[cmdk-item]_svg]:w-4 [&_[cmdk-item]_svg]:shrink-0"
        >
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="Search hospitals, cities or pages…"
        aria-label="Search pages or opportunities"
      />
      <CommandList className="max-h-[min(60vh,420px)]">
        <CommandEmpty>{searching ? "Searching…" : "Nothing matches that. Try a city or a hospital name."}</CommandEmpty>

        {trimmed.length > 0 && (
          <CommandGroup heading="Opportunities">
            <CommandItem value={`__search ${trimmed}`} onSelect={searchAll}>
              <Search className="mr-2 text-muted-foreground" aria-hidden />
              <span className="truncate">
                Search “<span className="text-foreground">{trimmed}</span>” in all opportunities
              </span>
              <ArrowRight className="ml-auto text-muted-foreground" aria-hidden />
            </CommandItem>
            {results.map((r) => (
              <CommandItem
                key={r.id}
                value={`__opp ${r.id} ${r.name}`}
                onSelect={() => go(`/opportunities/${r.slug || r.id}`)}
              >
                <Building2 className="mr-2 text-muted-foreground" aria-hidden />
                <div className="min-w-0">
                  <p className="truncate text-ui text-foreground">{r.name}</p>
                  {r.location && <p className="truncate text-meta text-muted-foreground">{r.location}</p>}
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {trimmed.length > 0 && pages.length > 0 && <CommandSeparator />}

        {pages.length > 0 && (
          <CommandGroup heading="Go to">
            {pages.map((p) => (
              <CommandItem key={p.path} value={`__page ${p.path} ${p.label}`} onSelect={() => go(p.path)}>
                <p.icon className="mr-2 text-muted-foreground" aria-hidden />
                {p.label}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
          <div className="hidden items-center justify-between border-t border-border bg-surface-sunken px-3 py-2 text-meta text-muted-foreground sm:flex">
            <span>
              <kbd className="rounded-sm border border-border bg-surface px-1 font-mono text-[11px]">↑↓</kbd> to
              move <kbd className="ml-2 rounded-sm border border-border bg-surface px-1 font-mono text-[11px]">↵</kbd>{" "}
              to open
            </span>
            <span>
              <kbd className="rounded-sm border border-border bg-surface px-1 font-mono text-[11px]">esc</kbd> to close
            </span>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
}

export default CommandPalette;
