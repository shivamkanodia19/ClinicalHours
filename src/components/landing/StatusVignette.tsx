import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Check, Search } from "lucide-react";
import { cn } from "@/lib/utils";

type Status = "accepting" | "rolling" | "soon";

const STATUS: Record<Status, { label: string; cls: string }> = {
  accepting: { label: "Accepting", cls: "bg-success-soft text-success" },
  rolling: { label: "Rolling", cls: "bg-info-soft text-info" },
  soon: { label: "Opening soon", cls: "bg-warning-soft text-warning" },
};

/** Illustrative rows (made-up names). `at` is when the "check" finishes, in ms after start. */
const ROWS: { name: string; meta: string; status: Status; at: number }[] = [
  { name: "Lakeside Medical Center", meta: "Hospital", status: "accepting", at: 1700 },
  { name: "Eastside Hospice", meta: "Hospice", status: "rolling", at: 2500 },
  { name: "Northgate Community Clinic", meta: "Clinic", status: "soon", at: 3200 },
  { name: "Riverbend Regional Hospital", meta: "Hospital", status: "accepting", at: 4000 },
];

const prefersReducedMotion = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Hero vignette: a tiny search result list whose status pills tick from "Checking" to a real
 * status, one by one, once. Decorative and clearly labelled as an example; the real results
 * live on /opportunities. Every row has a fixed height so nothing shifts as pills resolve.
 */
export function StatusVignette({ className }: { className?: string }) {
  const [reduce] = useState(prefersReducedMotion);
  const [done, setDone] = useState<number>(reduce ? ROWS.length : 0);

  useEffect(() => {
    if (reduce) return;
    // Start after first paint so the headline and search never compete with this.
    const timers = ROWS.map((r, i) => window.setTimeout(() => setDone(i + 1), 900 + r.at));
    return () => timers.forEach(window.clearTimeout);
  }, [reduce]);

  return (
    <motion.div
      aria-hidden="true"
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: 0.25, ease: [0.2, 0, 0, 1] }}
      className={cn("w-full max-w-md select-none rounded-lg border border-border bg-surface shadow-lg", className)}
    >
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <Search className="h-4 w-4 text-muted-foreground" />
        <span className="text-ui text-foreground">Houston, TX</span>
        <span className="ml-auto font-mono text-meta text-muted-foreground">Example</span>
      </div>
      <ul className="divide-y divide-border">
        {ROWS.map((r, i) => {
          const resolved = i < done;
          const s = STATUS[r.status];
          return (
            <li key={r.name} className="flex h-[4.25rem] items-center gap-3 px-4">
              <div className="min-w-0 flex-1">
                <p className="truncate text-ui font-semibold text-foreground">{r.name}</p>
                <p className="text-meta text-muted-foreground">{r.meta}</p>
              </div>
              <div className="flex w-[7.5rem] shrink-0 flex-col items-end gap-1">
                {resolved ? (
                  <motion.span
                    key="done"
                    initial={reduce ? false : { opacity: 0, y: 5, filter: "blur(3px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    transition={{ duration: 0.4, ease: [0.2, 0, 0, 1] }}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-meta font-medium",
                      s.cls,
                    )}
                  >
                    {r.status === "accepting" ? (
                      <Check className="h-3 w-3" strokeWidth={2.5} />
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                    )}
                    {s.label}
                  </motion.span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-meta font-medium text-muted-foreground">
                    <span className="flex gap-0.5">
                      {[0, 1, 2].map((d) => (
                        <span
                          key={d}
                          className="h-1 w-1 animate-pulse rounded-full bg-current"
                          style={{ animationDelay: `${d * 160}ms` }}
                        />
                      ))}
                    </span>
                    Checking
                  </span>
                )}
                <span
                  className={cn(
                    "font-mono text-[0.6875rem] leading-none text-muted-foreground transition-opacity duration-500",
                    resolved ? "opacity-100" : "opacity-0",
                  )}
                >
                  Checked today
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="border-t border-border px-4 py-2.5 text-meta text-muted-foreground">
        Checked against each hospital's own site.
      </p>
    </motion.div>
  );
}
