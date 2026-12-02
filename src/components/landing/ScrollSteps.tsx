import { useRef, type ReactNode } from "react";
import { motion, useInView, useReducedMotion, useScroll } from "motion/react";
import { cn } from "@/lib/utils";

export interface ScrollStep {
  title: string;
  body: string;
  /** Link and any extra line under the body. */
  extra?: ReactNode;
  /** The picture for this step (screenshot or vignette). */
  visual: ReactNode;
}

/**
 * Numbered steps on a vertical rail. The rail fills as you scroll and each number lights up
 * as its step crosses the middle of the viewport. With reduced motion everything is shown filled.
 */
export function ScrollSteps({ steps }: { steps: ScrollStep[] }) {
  const listRef = useRef<HTMLOListElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: listRef, offset: ["start 60%", "end 55%"] });

  return (
    <ol ref={listRef} className="relative space-y-16 pl-12 md:space-y-24 md:pl-16">
      <span aria-hidden="true" className="absolute bottom-4 left-4 top-4 w-px bg-border">
        <motion.span
          className="block h-full w-full origin-top bg-primary"
          style={{ scaleY: reduce ? 1 : scrollYProgress }}
        />
      </span>
      {steps.map((step, i) => (
        <Step key={step.title} step={step} index={i} reduce={!!reduce} />
      ))}
    </ol>
  );
}

function Step({ step, index, reduce }: { step: ScrollStep; index: number; reduce: boolean }) {
  const ref = useRef<HTMLLIElement>(null);
  const inView = useInView(ref, { once: true, margin: "-45% 0px -45% 0px" });
  const lit = reduce || inView;
  return (
    <li
      ref={ref}
      className="relative grid grid-cols-[minmax(0,1fr)] items-center gap-8 lg:grid-cols-12 lg:gap-12"
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute -left-12 top-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-primary text-ui font-semibold tabular-nums transition-colors duration-300 ease-ledger md:-left-16",
          lit ? "bg-primary text-primary-foreground" : "bg-background text-primary",
        )}
      >
        {index + 1}
      </span>
      <div className="lg:col-span-4">
        <h3 className="text-h3 font-semibold text-foreground">
          <span className="sr-only">Step {index + 1}: </span>
          {step.title}
        </h3>
        <p className="mt-2 text-body text-muted-foreground">{step.body}</p>
        {step.extra}
      </div>
      <div className="lg:col-span-8">{step.visual}</div>
    </li>
  );
}
