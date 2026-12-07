import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { motion, useInView } from "motion/react";
import { cn } from "@/lib/utils";
import { EASE, StatusSlot, usePrefersReducedMotion, type RowStatus } from "./demoParts";

export interface JourneyStep {
  title: string;
  body: string;
  extra?: ReactNode;
}

/* One listing, five moments. All names, dates and hours are made up for the example. */

const ROW_STATUS: RowStatus[] = [
  { tone: "accepting", label: "Accepting", sub: "Checked Dec 1" },
  { tone: "applied", label: "Applied", sub: "Follow up Dec 16" },
  { tone: "accepted", label: "Accepted", sub: "Orientation Jan 12" },
  { tone: "accepted", label: "Accepted", sub: "First shift Jan 14" },
  { tone: "accepted", label: "Accepted", sub: "First shift Jan 14" },
];

const TABS = ["Search", "Tracker", "Hours", "Journal"] as const;
const TAB_OF_STAGE = [0, 1, 1, 2, 3];

const OTHER_RESULTS: { name: string; meta: string; status: RowStatus }[] = [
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
];

/** Application log lines. `at`/`until` are the stages in which a line is shown; slot is its row. */
const APPLICATION_LOG: {
  slot: number;
  date: string;
  text: string;
  at: number;
  until?: number;
}[] = [
  {
    slot: 0,
    date: "Dec 3",
    text: "Applied on the hospital's volunteer page",
    at: 1,
  },
  { slot: 1, date: "Dec 16", text: "Follow up if no reply", at: 1, until: 1 },
  { slot: 1, date: "Dec 9", text: "Accepted by email", at: 2 },
  { slot: 2, date: "Jan 12", text: "Orientation", at: 2 },
];

/** Cross-fade in place (no sliding), so stage changes read as calm swaps, not jumps. */
const show = (on: boolean) => ({
  animate: { opacity: on ? 1 : 0 },
  transition: { duration: 0.25, ease: EASE },
  initial: false as const,
});

/** Later sections are drawn faintly before their step, so the sheet never looks half-built. */
const preview = (on: boolean) => ({
  animate: { opacity: on ? 1 : 0.35 },
  transition: { duration: 0.25, ease: EASE },
  initial: false as const,
});

/**
 * The sheet. One row (Lakeside Medical Center) stays put while its status, its dates and the
 * sections beneath it change as `stage` advances. `layoutStage` is how many sections take up
 * space, so the sheet never changes height while it animates.
 */
function JourneyPanel({ stage, layoutStage, className }: { stage: number; layoutStage: number; className?: string }) {
  const uid = useId();
  const tab = TAB_OF_STAGE[stage];
  return (
    <div
      aria-hidden="true"
      className={cn("select-none overflow-hidden rounded-lg border border-border bg-surface shadow-lg", className)}
    >
      <div className="flex h-12 items-stretch gap-4 border-b md:gap-6 border-border px-4 md:px-5">
        {TABS.map((t, i) => (
          <span
            key={t}
            className={cn(
              "relative flex items-center text-ui font-medium transition-colors duration-200",
              i === tab ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {t}
            {i === tab && (
              <motion.span
                layoutId={`tab-${uid}`}
                transition={{ duration: 0.25, ease: EASE }}
                className="absolute inset-x-0 -bottom-px h-0.5 bg-foreground"
              />
            )}
          </span>
        ))}
        <span className="ml-auto flex items-center font-mono text-meta text-muted-foreground">Example</span>
      </div>

      {/* The one listing. */}
      <div className="flex h-[4.75rem] items-center gap-3 border-b border-border px-4 md:px-5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-ui font-semibold leading-snug md:text-body text-foreground">
            Lakeside Medical Center
          </p>
          <p className="font-mono text-meta text-muted-foreground">Hospital · 2.1 mi</p>
        </div>
        <StatusSlot status={ROW_STATUS[stage]} />
      </div>

      {/* Zone A: other results, then the application log in the same space. */}
      <div className="relative h-[9.5rem]">
        <motion.ul {...show(stage === 0)} className="absolute inset-x-0 top-0" style={{ pointerEvents: "none" }}>
          {OTHER_RESULTS.map((r) => (
            <li key={r.name} className="flex h-[4.75rem] items-center gap-3 border-b border-border px-4 md:px-5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-ui font-semibold leading-snug md:text-body text-foreground">{r.name}</p>
                <p className="font-mono text-meta text-muted-foreground">{r.meta}</p>
              </div>
              <StatusSlot status={r.status} />
            </li>
          ))}
        </motion.ul>
        <ul className="absolute inset-x-0 top-0">
          {APPLICATION_LOG.map((l) => (
            <motion.li
              key={`${l.slot}-${l.date}`}
              {...show(stage >= l.at && stage <= (l.until ?? 9))}
              style={{ top: `${l.slot * 3.1667}rem` }}
              className="absolute inset-x-0 flex h-[3.1667rem] items-center gap-4 border-b border-border px-4 text-ui md:px-5"
            >
              <span className="w-12 shrink-0 font-mono text-meta text-muted-foreground">{l.date}</span>
              <span className="truncate text-foreground">{l.text}</span>
            </motion.li>
          ))}
        </ul>
      </div>

      {/* Zones B and C sit on ruled paper that the entries are written onto. */}
      <div
        className="relative"
        style={{
          backgroundImage:
            "repeating-linear-gradient(to bottom, transparent 0, transparent calc(2.25rem - 1px), hsl(var(--border)) calc(2.25rem - 1px), hsl(var(--border)) 2.25rem)",
        }}
      >
        {/* Zone B: hours. */}
        {layoutStage >= 3 && (
          <motion.div {...preview(stage >= 3)} className="border-t border-border bg-surface px-4 py-4 md:px-5">
            <div className="flex h-8 items-center gap-4 text-ui">
              <span className="w-12 shrink-0 font-mono text-meta text-muted-foreground">Jan 14</span>
              <span className="min-w-0 flex-1 truncate text-foreground">
                Lakeside Medical Center, patient transport
              </span>
              <span className="font-mono tabular-nums text-foreground">4 h</span>
            </div>
            <div className="mt-3 flex items-baseline justify-between text-meta text-muted-foreground">
              <span>Goal 100 h</span>
              <span className="font-mono tabular-nums text-foreground">{stage >= 3 ? "90" : "86"} h</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-sunken">
              <motion.div
                initial={false}
                animate={{ scaleX: stage >= 3 ? 0.9 : 0.86 }}
                transition={{ duration: 0.5, ease: EASE }}
                style={{ transformOrigin: "left" }}
                className="h-full w-full rounded-full bg-primary"
              />
            </div>
          </motion.div>
        )}

        {/* Zone C: one journal line. */}
        {layoutStage >= 4 && (
          <motion.div {...preview(stage >= 4)} className="border-t border-border bg-surface px-4 py-4 md:px-5">
            <div className="flex gap-4 text-ui">
              <span className="w-12 shrink-0 pt-0.5 font-mono text-meta text-muted-foreground">Jan 14</span>
              <p className="font-display text-body leading-snug text-foreground">
                Wheeled a patient to imaging. The tech let me watch the scan.
              </p>
            </div>
          </motion.div>
        )}
      </div>
    </div>
  );
}

/** Phone and reduced-motion version: each moment gets its own sheet that settles when scrolled to. */
function StageSnapshot({ index }: { index: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -15% 0px" });
  const reduce = usePrefersReducedMotion();
  const stage = reduce || inView ? index : Math.max(index - 1, 0);
  return (
    <div ref={ref}>
      <JourneyPanel stage={stage} layoutStage={index} />
    </div>
  );
}

/**
 * "One listing, start to finish." On desktop the sheet is pinned (CSS sticky) while the captions
 * scroll past; whichever caption crosses the middle of the viewport sets the stage. On phones,
 * and with reduced motion, every caption carries its own sheet instead. Captions are the text
 * equivalent for the decorative sheets.
 */
export function Journey({ steps }: { steps: JourneyStep[] }) {
  const reduce = usePrefersReducedMotion();
  const [stage, setStage] = useState(0);
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    if (reduce || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) setStage(Number((e.target as HTMLElement).dataset.stage));
        }
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    itemRefs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [reduce]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-12 lg:grid-cols-12">
      <ol className={reduce ? "lg:col-span-12" : "lg:col-span-5"}>
        {steps.map((s, i) => (
          <li
            key={s.title}
            ref={(el) => {
              itemRefs.current[i] = el;
            }}
            data-stage={i}
            className={cn(
              "py-10 first:pt-0",
              reduce
                ? "lg:grid lg:grid-cols-12 lg:items-center lg:gap-x-12 lg:py-14"
                : "lg:flex lg:min-h-[32vh] lg:flex-col lg:justify-center lg:py-0",
              !reduce && i === steps.length - 1 && "lg:min-h-[26vh]",
            )}
          >
            <div className={reduce ? "lg:col-span-5" : undefined}>
              <h3
                className={cn(
                  "font-display text-[1.75rem] font-medium leading-[1.1] tracking-[-0.02em] transition-colors duration-300 ease-ledger lg:text-[2.25rem]",
                  reduce || i === stage ? "text-foreground" : "text-foreground lg:text-muted-foreground",
                )}
              >
                <span className="sr-only">Step {i + 1}: </span>
                {s.title}
              </h3>
              <p className="mt-2 max-w-[28rem] text-body text-muted-foreground">{s.body}</p>
              {s.extra}
            </div>
            <div className={cn("mt-6", reduce ? "lg:col-span-7 lg:mt-0" : "lg:hidden")}>
              <StageSnapshot index={i} />
            </div>
          </li>
        ))}
      </ol>
      {!reduce && (
        <div className="hidden lg:col-span-7 lg:block lg:sticky lg:top-[calc(var(--nav-height)+3rem)] lg:self-start">
          <JourneyPanel stage={stage} layoutStage={4} />
        </div>
      )}
    </div>
  );
}
