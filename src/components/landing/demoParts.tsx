import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";

/** One easing for every landing motion: quick start, calm settle, no overshoot. */
export const EASE = [0.2, 0, 0, 1] as const;

export type Tone = "accepting" | "rolling" | "opens" | "closed" | "applied" | "accepted" | "checking";

const DOT: Record<Tone, string> = {
  accepting: "bg-success",
  rolling: "bg-info",
  opens: "bg-warning",
  closed: "border border-muted-foreground bg-transparent",
  applied: "bg-info",
  accepted: "bg-success",
  checking: "border border-muted-foreground bg-transparent",
};

export const usePrefersReducedMotion = () => {
  const [reduce, setReduce] = useState(
    () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const on = () => setReduce(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduce;
};

/** A hairline that is ruled across when it scrolls into view, once. Static with reduced motion. */
export function DrawnRule({ className }: { className?: string }) {
  const reduce = usePrefersReducedMotion();
  return (
    <motion.span
      aria-hidden="true"
      initial={reduce ? false : { scaleX: 0 }}
      whileInView={{ scaleX: 1 }}
      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
      transition={{ duration: 0.6, ease: EASE }}
      style={{ transformOrigin: "left" }}
      className={cn("block h-px w-full bg-foreground", className)}
    />
  );
}

export interface RowStatus {
  tone: Tone;
  label: string;
  /** Second line: when it was checked, a follow-up date. */
  sub?: string;
}

/**
 * Status cell that changes like a departure board: the old word slides up and out, the new one
 * rises in. Fixed size so nothing around it moves. Words always accompany the dot.
 */
export function StatusSlot({ status, className }: { status: RowStatus; className?: string }) {
  return (
    <span className={cn("relative block h-9 w-32 shrink-0 md:w-36 overflow-hidden", className)}>
      <AnimatePresence initial={false}>
        <motion.span
          key={`${status.tone}-${status.label}-${status.sub ?? ""}`}
          initial={{ y: "30%", opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: "-30%", opacity: 0 }}
          transition={{ duration: 0.22, ease: EASE }}
          className="absolute inset-0 flex flex-col items-end justify-center gap-0.5"
        >
          <span
            className={cn(
              "flex items-center gap-2 text-ui font-medium leading-5",
              status.tone === "checking" ? "text-muted-foreground" : "text-foreground",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "h-2 w-2 shrink-0 rounded-full",
                DOT[status.tone],
                status.tone === "checking" && "animate-pulse motion-reduce:animate-none",
              )}
            />
            {status.label}
          </span>
          <span className="h-4 font-mono text-[0.6875rem] leading-4 text-muted-foreground">{status.sub}</span>
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
