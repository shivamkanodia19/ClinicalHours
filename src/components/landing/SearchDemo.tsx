import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Pause, Play, Search } from "lucide-react";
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
];

const CHECKING: RowStatus = { tone: "checking", label: "Checking" };

/**
 * Hero demo: a scripted search that settles into results and resolves each row's status, then
 * runs again for another city. It starts as a complete static frame (so first paint and reduced
 * motion are the same picture), pauses on hover, focus, off-screen and hidden tabs, and has a
 * visible pause control. Decorative: aria-hidden, with the caption as its text equivalent.
 */
export function SearchDemo({ className }: { className?: string }) {
  const reduce = usePrefersReducedMotion();
  const rootRef = useRef<HTMLElement>(null);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [inView, setInView] = useState(false);
  const [visible, setVisible] = useState(true);

  const [city, setCity] = useState(0);
  const [typed, setTyped] = useState(CITIES[0].query.length);
  const [shown, setShown] = useState(4);
  const [resolved, setResolved] = useState(4);
  const cityRef = useRef(0);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), {
      threshold: 0.35,
    });
    io.observe(el);
    const onVis = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const active = !reduce && !paused && !hovered && inView && visible;

  useEffect(() => {
    if (!active) {
      // Never freeze on a half-finished frame.
      setTyped(CITIES[cityRef.current].query.length);
      setShown(4);
      setResolved(4);
      return;
    }
    let dead = false;
    const timers: number[] = [];
    const wait = (ms: number) =>
      new Promise<void>((r) => {
        timers.push(window.setTimeout(r, ms));
      });

    (async () => {
      await wait(3800);
      while (!dead) {
        const next = (cityRef.current + 1) % CITIES.length;
        setShown(0);
        setResolved(0);
        await wait(380);
        if (dead) return;
        cityRef.current = next;
        setCity(next);
        const q = CITIES[next].query;
        for (let i = 0; i <= q.length; i++) {
          setTyped(i);
          await wait(i === 0 ? 220 : 75);
          if (dead) return;
        }
        await wait(260);
        for (let i = 1; i <= 4; i++) {
          setShown(i);
          await wait(130);
          if (dead) return;
        }
        await wait(650);
        for (let i = 1; i <= 4; i++) {
          setResolved(i);
          await wait(520);
          if (dead) return;
        }
        await wait(4600);
      }
    })();

    return () => {
      dead = true;
      timers.forEach(window.clearTimeout);
    };
  }, [active]);

  const data = CITIES[city];

  return (
    <figure
      ref={rootRef}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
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
        <ul>
          {data.rows.map((r, i) => (
            <motion.li
              key={i}
              initial={false}
              animate={i < shown ? { opacity: 1, y: 0 } : { opacity: 0, y: 6 }}
              transition={{ duration: 0.32, ease: EASE }}
              className={cn(
                "flex h-[4.25rem] items-center gap-3 border-b border-border px-4 last:border-b-0 md:h-[4.75rem] md:px-5",
                i >= 2 && "max-sm:hidden",
              )}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-ui font-semibold leading-snug md:text-body text-foreground">{r.name}</p>
                <p className="font-mono text-meta text-muted-foreground">{r.meta}</p>
              </div>
              <StatusSlot status={i < resolved ? r.status : CHECKING} />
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
