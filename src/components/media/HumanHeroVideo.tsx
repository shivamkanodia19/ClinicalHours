import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SmartVideo } from "./SmartVideo";
import { humanClips, type HumanClip } from "./humanClips";
import { prefersLightMedia, prefersSaveData, prefetchClip } from "./mediaSources";

interface HumanHeroVideoProps {
  /** Clips to rotate through, in order. Defaults to the hero set. */
  clips?: HumanClip[];
  /** Crossfade length in ms. */
  fadeMs?: number;
  className?: string;
}

const HERO_IDS = ["human-2", "human-1", "human-5", "human-4"];
const HERO_CLIPS = HERO_IDS.map((id) => humanClips.find((c) => c.id === id)).filter(
  (c): c is HumanClip => Boolean(c),
);

interface Layer {
  key: number;
  clip: number;
}

/**
 * Real-people footage for the Home hero.
 *
 * - The first poster renders immediately (high priority), so there is never an empty box.
 * - One clip plays at a time. When it ends, the next one fades in over it, then the old layer
 *   is dropped. The next clip is prefetched once the current one is half played.
 * - SmartVideo handles AV1 -> H.264 -> 720p sources, pausing off-screen and in hidden tabs.
 *   A paused clip never ends, so rotation stops too.
 * - Reduced motion or Save-Data: the first poster only. No video is fetched.
 *
 * Decorative: the headline next to it carries the meaning, so it is hidden from assistive tech.
 */
export function HumanHeroVideo({ clips = HERO_CLIPS, fadeMs = 1400, className }: HumanHeroVideoProps) {
  const [still] = useState(prefersSaveData);
  const [layers, setLayers] = useState<Layer[]>([{ key: 0, clip: 0 }]);
  const keyRef = useRef(0);
  const prefetchedFor = useRef(-1);
  const lightRef = useRef<boolean | null>(null);
  const multi = clips.length > 1;
  const top = layers[layers.length - 1];

  const advance = useCallback(() => {
    keyRef.current += 1;
    const key = keyRef.current;
    setLayers((prev) => {
      const last = prev[prev.length - 1];
      return [...prev.slice(-1), { key, clip: (last.clip + 1) % clips.length }];
    });
  }, [clips.length]);

  // Drop the layer underneath once the fade has finished.
  useEffect(() => {
    if (layers.length < 2) return;
    const id = window.setTimeout(() => setLayers((prev) => prev.slice(-1)), fadeMs + 100);
    return () => window.clearTimeout(id);
  }, [layers, fadeMs]);

  const handleProgress = useCallback(
    (f: number) => {
      if (!multi || f < 0.5 || prefetchedFor.current === top.key) return;
      prefetchedFor.current = top.key;
      lightRef.current ??= prefersLightMedia();
      prefetchClip(clips[(top.clip + 1) % clips.length].id, lightRef.current);
    },
    [clips, multi, top],
  );

  if (clips.length === 0) return null;

  return (
    <div aria-hidden="true" className={cn("relative isolate overflow-hidden bg-surface-sunken", className)}>
      {layers.map((layer) => (
        <FadeLayer key={layer.key} fadeMs={fadeMs} instant={layer.key === 0}>
          <SmartVideo
            name={clips[layer.clip].id}
            aspectRatio="auto"
            className="h-full w-full"
            priority={layer.key === 0}
            posterOnly={still}
            loop={!multi}
            active={layer.key === top.key}
            onProgress={layer.key === top.key && multi ? handleProgress : undefined}
            onEnded={layer.key === top.key && multi ? advance : undefined}
          />
        </FadeLayer>
      ))}
      {/* A light warm wash so the footage sits on the paper palette. No text sits on it. */}
      <div className="pointer-events-none absolute inset-0 bg-sand/15 mix-blend-multiply" />
    </div>
  );
}

function FadeLayer({ children, fadeMs, instant }: { children: ReactNode; fadeMs: number; instant: boolean }) {
  const [shown, setShown] = useState(instant);
  useEffect(() => {
    if (instant) return;
    const id = window.requestAnimationFrame(() => setShown(true));
    return () => window.cancelAnimationFrame(id);
  }, [instant]);
  return (
    <div
      className={cn("absolute inset-0 transition-opacity ease-ledger", shown ? "opacity-100" : "opacity-0")}
      style={{ transitionDuration: `${fadeMs}ms` }}
    >
      {children}
    </div>
  );
}

export default HumanHeroVideo;
