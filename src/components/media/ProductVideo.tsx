import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { SmartVideo } from "./SmartVideo";
import { posterFor, prefersLightMedia, prefetchClip } from "./mediaSources";
import { PRODUCT_CLIPS, type ProductClip } from "./clips";

interface ProductVideoProps {
  clips?: ProductClip[];
  /** Above-the-fold usage: loads the first poster with high priority. */
  priority?: boolean;
  /** Show the clip switcher under the frame (default true when there is more than one clip). */
  showTabs?: boolean;
  className?: string;
}

const ASPECT = "16 / 9.2";

/**
 * Product screen recordings in a browser frame.
 * Only one <video> decodes at a time; the next clip is prefetched once the current one
 * is half played, and its poster is shown instantly on swap.
 */
export function ProductVideo({ clips = PRODUCT_CLIPS, priority = false, showTabs, className }: ProductVideoProps) {
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const lightRef = useRef<boolean | null>(null);
  const prefetchedFor = useRef<number>(-1);
  const multi = clips.length > 1;
  const tabs = showTabs ?? multi;
  const clip = clips[index] ?? clips[0];

  const next = useCallback(() => {
    setProgress(0);
    setIndex((i) => (i + 1) % clips.length);
  }, [clips.length]);

  const handleProgress = useCallback(
    (f: number) => {
      setProgress(f);
      if (multi && f >= 0.5 && prefetchedFor.current !== index) {
        prefetchedFor.current = index;
        lightRef.current ??= prefersLightMedia();
        prefetchClip(clips[(index + 1) % clips.length].name, lightRef.current);
      }
    },
    [clips, index, multi],
  );

  // Warm the second poster after first paint so a manual tab switch never shows an empty frame.
  useEffect(() => {
    if (!multi || typeof window === "undefined") return;
    const id = window.setTimeout(() => {
      clips.slice(1).forEach((c) => {
        const img = new Image();
        img.decoding = "async";
        img.src = posterFor(c.name);
      });
    }, 1500);
    return () => window.clearTimeout(id);
  }, [clips, multi]);

  return (
    <figure className={cn("relative", className)}>
      <div className="overflow-hidden rounded-2xl border border-border-strong bg-surface shadow-elev-lg">
        {/* Browser chrome */}
        <div className="flex h-9 items-center gap-3 border-b border-border bg-surface-raised/80 px-3 sm:h-10 sm:px-4">
          <div className="flex gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-foreground/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-foreground/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-foreground/15" />
          </div>
          <div className="mx-auto flex h-6 min-w-0 max-w-xs flex-1 items-center justify-center gap-1.5 rounded-md bg-background/60 px-3 text-[11px] text-muted-foreground sm:text-xs">
            <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate">clinicalhours.org/{clip.path}</span>
          </div>
          <div className="w-[42px]" aria-hidden="true" />
        </div>

        {/* Viewport: fixed aspect box so swaps never shift layout */}
        <div className="relative" style={{ aspectRatio: ASPECT }}>
          <AnimatePresence initial={false}>
            <motion.div
              key={clip.name}
              className="absolute inset-0"
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduce ? undefined : { opacity: 0 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            >
              <SmartVideo
                name={clip.name}
                aspectRatio={ASPECT}
                className="h-full w-full"
                fit="cover"
                priority={priority && index === 0}
                loop={!multi}
                label={clip.description}
                onProgress={multi ? handleProgress : undefined}
                onEnded={multi ? next : undefined}
              />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {tabs && (
        <div className="mt-4 flex justify-center">
          <div
            role="group"
            aria-label="Choose product preview"
            className="inline-flex gap-1 rounded-full border border-border bg-surface/80 p-1"
          >
            {clips.map((c, i) => {
              const isActive = i === index;
              return (
                <button
                  key={c.name}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    setProgress(0);
                    setIndex(i);
                  }}
                  className={cn(
                    "relative overflow-hidden rounded-full px-4 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isActive ? "bg-surface-overlay text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {c.label}
                  {isActive && !reduce && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-3 bottom-0.5 h-px origin-left bg-primary/70"
                      style={{ transform: `scaleX(${progress})` }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </figure>
  );
}

export default ProductVideo;
