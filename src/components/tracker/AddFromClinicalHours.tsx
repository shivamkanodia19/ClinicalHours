import { useEffect, useState } from "react";
import { Plus, Search } from "lucide-react";
import { nameSearchFilter, rankByMatch } from "@/lib/searchMatch";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

interface Hit {
  id: string;
  name: string;
  slug: string | null;
  type: string | null;
  location: string | null;
  website: string | null;
}

export function AddFromClinicalHours({
  existingOpportunityIds,
  onAdd,
}: {
  existingOpportunityIds: Set<string>;
  onAdd: (hit: Hit) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const term = q.trim().replace(/[%_,()]/g, " ").trim();
    if (term.length < 2) {
      setHits([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const t = setTimeout(async () => {
      const filter = nameSearchFilter(term);
      let query = supabase.from("opportunities").select("id, name, slug, type, location, website");
      if (filter) query = query.or(filter);
      const { data } = await query.limit(30);
      if (!cancelled) {
        const seen = new Set<string>();
        const unique = rankByMatch((data ?? []) as Hit[], term).filter((h) => {
          const k = `${h.name}|${h.location}`.toLowerCase();
          return seen.has(k) ? false : (seen.add(k), true);
        });
        setHits(unique.slice(0, 8));
        setLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="secondary">
          <Plus className="mr-1 h-3.5 w-3.5" aria-hidden />
          Add from ClinicalHours
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by clinic or hospital name" aria-label="Search ClinicalHours sites" className="h-8 pl-7" />
        </div>
        <ul className="mt-2 max-h-64 overflow-auto" aria-live="polite">
          {hits.map((h) => {
            const added = existingOpportunityIds.has(h.id);
            return (
              <li key={h.id}>
                <button
                  type="button"
                  disabled={added}
                  onClick={async () => {
                    if (await onAdd(h)) setOpen(false);
                  }}
                  className="flex w-full flex-col items-start rounded-sm px-2 py-1.5 text-left text-ui hover:bg-accent disabled:opacity-50"
                >
                  <span className="font-medium">{h.name}</span>
                  <span className="text-meta text-muted-foreground">{added ? "Already on your tracker" : h.location}</span>
                </button>
              </li>
            );
          })}
          {!loading && q.trim().length >= 2 && hits.length === 0 && (
            <li className="px-2 py-1.5 text-meta text-muted-foreground">No matches. Add it as your own clinic instead.</li>
          )}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
