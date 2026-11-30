import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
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
 * Product screen recordings in a plain 1px frame.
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
      {/* Plain 1px frame. The recording speaks for itself: no fake browser chrome, no glow. */}
      <div className="overflow-hidden rounded-lg border border-border bg-surface">
        {/* Fixed aspect box so swaps never shift layout */}
        <div className="relative" style={{ aspectRatio: ASPECT }}>
          <AnimatePresence initial={false}>
            <motion.div
              key={clip.name}
              className="absolute inset-0"
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduce ? undefined : { opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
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
        <div role="group" aria-label="Choose which recording to play" className="mt-3 flex gap-6 border-b border-border">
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
                  "relative -mb-px pb-2 pt-1 text-ui font-medium transition-colors duration-150 ease-ledger",
                  isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {c.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-primary"
                    style={reduce ? undefined : { transform: `scaleX(${Math.max(progress, 0.04)})` }}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </figure>
  );
}

export default ProductVideo;
