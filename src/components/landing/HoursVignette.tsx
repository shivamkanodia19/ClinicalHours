import { useEffect, useRef, useState } from "react";
import { motion, useInView } from "motion/react";
import { cn } from "@/lib/utils";

/** Illustrative log (made-up entries). */
const ENTRIES = [
  { date: "Mar 4", place: "Lakeside Medical Center", hours: 4 },
  { date: "Mar 11", place: "Lakeside Medical Center", hours: 4 },
  { date: "Mar 19", place: "Eastside Hospice", hours: 6 },
];
const GOAL = 100;

const prefersReducedMotion = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Step 3 vignette: entries land in a log one at a time and a bar fills with the running total.
 * Starts when scrolled into view, plays once. Fixed row heights, so no layout shift.
 */
export function HoursVignette({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -20% 0px" });
  const [reduce] = useState(prefersReducedMotion);
  const [shown, setShown] = useState(reduce ? ENTRIES.length : 0);

  useEffect(() => {
    if (reduce || !inView) return;
    const timers = ENTRIES.map((_, i) => window.setTimeout(() => setShown(i + 1), 350 + i * 750));
    return () => timers.forEach(window.clearTimeout);
  }, [inView, reduce]);

  const total = ENTRIES.slice(0, shown).reduce((n, e) => n + e.hours, 0);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={cn("w-full select-none rounded-lg border border-border bg-surface", className)}
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <span className="text-ui font-semibold text-foreground">Hour log</span>
        <span className="font-mono text-meta text-muted-foreground">Example</span>
      </div>
      <ul className="divide-y divide-border">
        {ENTRIES.map((e, i) => (
          <motion.li
            key={e.date}
            initial={false}
            animate={i < shown ? { opacity: 1, x: 0 } : { opacity: 0, x: -10 }}
            transition={{ duration: 0.45, ease: [0.2, 0, 0, 1] }}
            className="flex h-12 items-center gap-3 px-4 text-ui"
          >
            <span className="w-12 shrink-0 font-mono text-meta text-muted-foreground">{e.date}</span>
            <span className="min-w-0 flex-1 truncate text-foreground">{e.place}</span>
            <span className="font-mono tabular-nums text-foreground">{e.hours} h</span>
          </motion.li>
        ))}
      </ul>
      <div className="border-t border-border px-4 py-4">
        <div className="flex items-baseline justify-between text-meta text-muted-foreground">
          <span>Goal: {GOAL} h</span>
          <span className="font-mono tabular-nums text-foreground">{total} h logged</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-sunken">
          <motion.div
            initial={false}
            animate={{ scaleX: total / GOAL }}
            transition={{ duration: 0.6, ease: [0.2, 0, 0, 1] }}
            style={{ transformOrigin: "left" }}
            className="h-full w-full rounded-full bg-primary"
          />
        </div>
      </div>
    </div>
  );
}
