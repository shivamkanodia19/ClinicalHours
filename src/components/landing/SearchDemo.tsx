import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Bookmark, Pause, Play, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { EASE, StatusSlot, usePrefersReducedMotion, type RowStatus } from "./demoParts";

interface Result {
  name: string;
  meta: string;
  status: RowStatus;
}

/** Made-up programs and dates. The sheet is labelled "Example" and never claims to be live. */
const CITIES: { query: string; rows: Result[] }[] = [
  {
    query: "Houston, TX",
    rows: [
      {
        name: "Lakeside Medical Center",
        meta: "Hospital · 2.1 mi",
        status: { tone: "accepting", label: "Accepting", sub: "Checked Dec 1" },
      },
      {
        name: "Eastside Hospice",
        meta: "Hospice · 4.8 mi",
        status: { tone: "rolling", label: "Rolling", sub: "Checked Dec 1" },
      },
      {
        name: "Northgate Community Clinic",
        meta: "Clinic · 6.3 mi",
        status: { tone: "opens", label: "Opens Jan 6", sub: "Checked Nov 30" },
      },
      {
        name: "Riverbend Regional Hospital",
        meta: "Hospital · 9.0 mi",
        status: { tone: "closed", label: "Closed", sub: "Checked Dec 1" },
      },
    ],
  },
  {
    query: "Chicago, IL",
    rows: [
      {
        name: "Northside Memorial Hospital",
        meta: "Hospital · 1.4 mi",
        status: { tone: "opens", label: "Opens Jan 12", sub: "Checked Dec 1" },
      },
      {
        name: "Brookfield Hospice House",
        meta: "Hospice · 3.7 mi",
        status: {
          tone: "accepting",
          label: "Accepting",
          sub: "Checked Nov 29",
        },
      },
      {
        name: "Pilsen Community Clinic",
        meta: "Clinic · 5.2 mi",
        status: { tone: "rolling", label: "Rolling", sub: "Checked Dec 1" },
      },
      {
        name: "Calumet Regional Hospital",
        meta: "Hospital · 11.6 mi",
        status: { tone: "closed", label: "Closed", sub: "Checked Nov 28" },
      },
    ],
  },
  {
    query: "Phoenix, AZ",
    rows: [
      {
        name: "Desert Valley Medical Center",
        meta: "Hospital · 3.2 mi",
        status: { tone: "rolling", label: "Rolling", sub: "Checked Dec 1" },
      },
      {
        name: "Camelback Children's Clinic",
        meta: "Clinic · 4.0 mi",
        status: { tone: "accepting", label: "Accepting", sub: "Checked Dec 1" },
      },
      {
        name: "Saguaro Hospice",
        meta: "Hospice · 7.5 mi",
        status: { tone: "opens", label: "Opens Feb 2", sub: "Checked Nov 30" },
      },
      {
        name: "Mesa General Hospital",
        meta: "Hospital · 12.8 mi",
        status: { tone: "closed", label: "Closed", sub: "Checked Dec 1" },
      },
    ],
  },
];

const CHECKING: RowStatus = { tone: "checking", label: "Checking", sub: "Reading site…" };

/** Wash a row briefly in its status color the moment the status lands. */
const FLASH: Partial<Record<RowStatus["tone"], string>> = {
  accepting: "bg-success/15",
  rolling: "bg-info/15",
  opens: "bg-warning/15",
};

function tally(rows: Result[], resolved: number): string {
  const done = rows.slice(0, resolved);
  const open = done.filter((r) => r.status.tone === "accepting" || r.status.tone === "rolling").length;
  const soon = done.filter((r) => r.status.tone === "opens").length;
  const parts = [`${open} taking applications`];
  if (soon) parts.push(`${soon} opening soon`);
  return parts.join(" · ");
}

/**
 * Hero demo: a scripted search that settles into results and resolves each row's status, then
 * runs again for another city: rows are scanned, statuses land with a color wash, a tally and progress bar update, and the open listing is saved. It starts as a complete static frame (so first paint and reduced
 * motion are the same picture), pauses off-screen and in hidden tabs, and has a
 * visible pause control. Decorative: aria-hidden, with the caption as its text equivalent.
 */
export function SearchDemo({ className }: { className?: string }) {
  const reduce = usePrefersReducedMotion();
  const rootRef = useRef<HTMLElement>(null);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(false);
  const [visible, setVisible] = useState(true);

  const [city, setCity] = useState(0);
  const [typed, setTyped] = useState(CITIES[0].query.length);
  const [shown, setShown] = useState(4);
  const [resolved, setResolved] = useState(4);
  const [saved, setSaved] = useState(-1);
  const cityRef = useRef(0);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    // Threshold 0: only stop (and reset) once the sheet is fully off-screen, so the reset is never seen.
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), {
      threshold: 0,
    });
    io.observe(el);
    const onVis = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const active = !reduce && !paused && inView && visible;

  useEffect(() => {
    if (!active) {
      // Never freeze on a half-finished frame.
      setTyped(CITIES[cityRef.current].query.length);
      setShown(4);
      setResolved(4);
      setSaved(-1);
      return;
    }
    let dead = false;
    const timers: number[] = [];
    const wait = (ms: number) =>
      new Promise<void>((r) => {
        timers.push(window.setTimeout(r, ms));
      });

    (async () => {
      await wait(1200);
      while (!dead) {
        const next = (cityRef.current + 1) % CITIES.length;
        setShown(0);
        setResolved(0);
        setSaved(-1);
        await wait(320);
        if (dead) return;
        cityRef.current = next;
        setCity(next);
        const q = CITIES[next].query;
        for (let i = 0; i <= q.length; i++) {
          setTyped(i);
          await wait(i === 0 ? 160 : 55);
          if (dead) return;
        }
        await wait(180);
        for (let i = 1; i <= 4; i++) {
          setShown(i);
          await wait(90);
          if (dead) return;
        }
        await wait(380);
        for (let i = 1; i <= 4; i++) {
          setResolved(i);
          await wait(430);
          if (dead) return;
        }
        await wait(380);
        setSaved(CITIES[next].rows.findIndex((r) => r.status.tone === "accepting"));
        await wait(2600);
      }
    })();

    return () => {
      dead = true;
      timers.forEach(window.clearTimeout);
    };
  }, [active]);

  const data = CITIES[city];
  const checking = shown > 0 && resolved < 4;

  return (
    <figure
      ref={rootRef}
      className={cn("w-full overflow-hidden rounded-lg border border-border bg-surface shadow-lg", className)}
    >
      <div aria-hidden="true" className="select-none">
        <div className="flex h-14 items-center gap-3 border-b border-border px-4 md:px-5">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 flex-1 items-center text-body text-foreground">
            <span className="whitespace-pre">{data.query.slice(0, typed)}</span>
            {active && <span className="ml-px h-5 w-px animate-ch-caret bg-foreground" />}
          </span>
          <span className="font-mono text-meta text-muted-foreground">Example</span>
        </div>
        {/* Live strip: a progress bar while sites are read, then a running tally. */}
        <div className="relative flex h-8 items-center gap-2 border-b border-border bg-surface-sunken/60 px-4 font-mono text-[0.6875rem] text-muted-foreground md:px-5">
          <span
            className={cn(
              "h-1.5 w-1.5 shrink-0 rounded-full",
              checking ? "animate-pulse bg-warning motion-reduce:animate-none" : "bg-success",
            )}
          />
          <span className="truncate">
            {shown === 0
              ? "Searching…"
              : checking
                ? `Checking ${4 - resolved} of 4 volunteer pages…`
                : tally(data.rows, resolved)}
          </span>
          <motion.span
            aria-hidden="true"
            initial={false}
            animate={{ scaleX: shown === 0 ? 0 : resolved / 4, opacity: checking ? 1 : 0 }}
            transition={{ duration: 0.4, ease: EASE }}
            style={{ transformOrigin: "left" }}
            className="absolute inset-x-0 bottom-0 h-0.5 bg-primary"
          />
        </div>
        <ul>
          {data.rows.map((r, i) => (
            <motion.li
              key={`${city}-${i}`}
              initial={false}
              animate={{ opacity: i < shown ? 1 : 0 }}
              transition={{ duration: 0.25, ease: EASE }}
              className={cn(
                "relative flex h-[4.25rem] items-center gap-3 overflow-hidden border-b border-border px-4 last:border-b-0 md:h-[4.75rem] md:px-5",
                i >= 2 && "max-sm:hidden",
              )}
            >
              {/* Scan sweep while this row's site is being read. */}
              {active && i < shown && i >= resolved && (
                <motion.span
                  aria-hidden="true"
                  initial={{ x: "-100%" }}
                  animate={{ x: "100%" }}
                  transition={{ duration: 1.6, ease: "linear", repeat: Infinity }}
                  className="pointer-events-none absolute inset-y-0 left-0 w-full bg-[linear-gradient(90deg,transparent,hsl(var(--primary)/0.08),transparent)]"
                />
              )}
              {/* Color wash the moment the status lands. */}
              {i < resolved && FLASH[r.status.tone] && (
                <motion.span
                  key={`flash-${city}-${resolved > i}`}
                  aria-hidden="true"
                  initial={{ opacity: active ? 1 : 0 }}
                  animate={{ opacity: 0 }}
                  transition={{ duration: 0.8, ease: EASE }}
                  className={cn("pointer-events-none absolute inset-0", FLASH[r.status.tone])}
                />
              )}
              <div className="relative min-w-0 flex-1">
                <p className="truncate text-ui font-semibold leading-snug md:text-body text-foreground">{r.name}</p>
                <p className="font-mono text-meta text-muted-foreground">{r.meta}</p>
              </div>
              <motion.span
                aria-hidden="true"
                initial={false}
                animate={{ opacity: saved === i ? 1 : 0 }}
                transition={{ duration: 0.25, ease: EASE }}
                className="relative inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[0.6875rem] font-medium text-primary-foreground max-sm:hidden"
              >
                <Bookmark className="h-3 w-3 fill-current" />
                Saved
              </motion.span>
              <StatusSlot status={i < resolved ? r.status : CHECKING} className="relative" />
            </motion.li>
          ))}
        </ul>
      </div>
      <figcaption className="flex flex-wrap items-center border-t border-border px-4 py-2.5 md:px-5 justify-between gap-x-4 gap-y-1 text-meta text-muted-foreground">
        <span>
          Example results. A status is shown only where we've read the program's own site
          <span className="max-sm:hidden">, with the date we checked</span>.
        </span>
        {!reduce && (
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-pressed={paused}
            className="inline-flex items-center gap-1.5 rounded-sm text-foreground underline decoration-1 underline-offset-[0.16em] hover:text-primary"
          >
            {paused ? (
              <Play className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Pause className="h-3 w-3" aria-hidden="true" />
            )}
            {paused ? "Play demo" : "Pause demo"}
          </button>
        )}
      </figcaption>
    </figure>
  );
}
