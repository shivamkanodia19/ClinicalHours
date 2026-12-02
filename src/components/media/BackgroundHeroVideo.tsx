import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  prefersLightMedia,
  prefersReducedMotion,
  prefersSaveData,
  remainingSources,
  sourcesExhausted,
  sourcesFor,
} from "./mediaSources";
import { markMuted, useResilientPlay } from "./useResilientPlay";

/**
 * Full-bleed background video for the home hero.
 *
 * Built to always show something and play whenever the browser allows:
 * - the poster paints immediately; the video fades in only once frames are actually playing
 * - <source> list AV1 -> H.264 -> 720p H.264 (phones and slow connections get 720p only). A source that
 *   errors or never starts is dropped and the next one is tried; if all fail the poster stays
 * - if autoplay is refused (iOS Low Power Mode, data saver) the poster stays and play() is retried on the
 *   first touch, click, key press or scroll
 * - pauses when scrolled off screen or when the tab is hidden
 * - reduced motion or Save-Data: poster only, no video download
 * - no CSS filters on the video; the clip is color-graded and dimmed at encode time
 */
export interface BackgroundClip {
  /** Base name in /public/media, e.g. "bg-1" → bg-1.av1.mp4, bg-1.mp4, bg-1.720.mp4, bg-1.poster.jpg */
  name: string;
  /** Plain description for screen readers is not needed (decorative), kept for maintainers. */
  description: string;
}

export function BackgroundHeroVideo({ clip, className }: { clip: BackgroundClip; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [failed, setFailed] = useState(0);
  const [ready, setReady] = useState(false);
  const [inView, setInView] = useState(true);
  const [pageVisible, setPageVisible] = useState(true);
  const poster = `/media/${clip.name}.poster.jpg`;

  useEffect(() => {
    setEnabled(!(prefersReducedMotion() || prefersSaveData()));
    setFailed(0);
    setReady(false);
  }, [clip.name]);

  const all = sourcesFor(clip.name, prefersLightMedia());
  const sources = remainingSources(all, failed);
  const showVideo = enabled && !sourcesExhausted(all, failed);

  const failSource = useCallback(() => {
    setReady(false);
    setFailed((n) => n + 1);
  }, []);

  useEffect(() => {
    const el = ref.current;
    const onVis = () => setPageVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    if (!el || typeof IntersectionObserver === "undefined") {
      return () => document.removeEventListener("visibilitychange", onVis);
    }
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [showVideo, failed]);

  useResilientPlay(ref, showVideo && inView && pageVisible, {
    resetKey: `${showVideo}-${failed}`,
    canFallBack: sources.length > 1,
    onStall: failSource,
  });

  return (
    <div className={cn("absolute inset-0 overflow-hidden bg-[#1b1714]", className)} aria-hidden="true">
      <img
        src={poster}
        alt=""
        decoding="async"
        // React 18 only forwards the lowercase attribute without a warning.
        {...({ fetchpriority: "high" } as Record<string, string>)}
        className="absolute inset-0 h-full w-full object-cover"
      />
      {showVideo && (
        <video
          key={failed}
          ref={(el) => {
            ref.current = el;
            markMuted(el);
          }}
          poster={poster}
          muted
          loop
          playsInline
          autoPlay
          preload="auto"
          disablePictureInPicture
          onPlaying={() => setReady(true)}
          onError={failSource}
          className={cn(
            "absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ease-out",
            ready ? "opacity-100" : "opacity-0",
          )}
        >
          {sources.map((s, i) => (
            // A <video>'s own error event only fires when the LAST source fails to load.
            <source key={s.src} src={s.src} type={s.type} onError={i === sources.length - 1 ? failSource : undefined} />
          ))}
        </video>
      )}
    </div>
  );
}

export default BackgroundHeroVideo;
