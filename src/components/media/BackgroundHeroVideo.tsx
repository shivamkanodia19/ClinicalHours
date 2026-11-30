import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Full-bleed background video for the home hero.
 *
 * Built to stay smooth:
 * - one <video> element, one looping clip (no crossfading carousel, so only one decoder runs)
 * - the source is chosen once (AV1 if supported, else H.264; 720p on small or slow connections),
 *   so the browser downloads exactly one file
 * - the poster paints immediately and the video fades in only once it can play through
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

function pickSource(name: string): string | null {
  if (typeof window === "undefined") return null;
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (reduceMotion || conn?.saveData) return null;

  const small = window.matchMedia?.("(max-width: 768px)").matches;
  const slow = conn?.effectiveType ? /(^|-)2g|3g/.test(conn.effectiveType) : false;
  if (small || slow) return `/media/${name}.720.mp4`;

  const probe = document.createElement("video");
  const av1 = probe.canPlayType('video/mp4; codecs="av01.0.08M.08"');
  return av1 === "probably" || av1 === "maybe" ? `/media/${name}.av1.mp4` : `/media/${name}.mp4`;
}

export function BackgroundHeroVideo({ clip, className }: { clip: BackgroundClip; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const poster = `/media/${clip.name}.poster.jpg`;

  useEffect(() => {
    setSrc(pickSource(clip.name));
    setReady(false);
  }, [clip.name]);

  useEffect(() => {
    const video = ref.current;
    if (!video || !src) return;

    let inView = true;
    const sync = () => {
      if (inView && document.visibilityState === "visible") {
        void video.play().catch(() => undefined);
      } else {
        video.pause();
      }
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting;
        sync();
      },
      { threshold: 0.05 },
    );
    io.observe(video);
    document.addEventListener("visibilitychange", sync);
    sync();

    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [src]);

  return (
    <div className={cn("absolute inset-0 overflow-hidden bg-[#1b1714]", className)} aria-hidden="true">
      <img
        src={poster}
        alt=""
        decoding="async"
        fetchPriority="high"
        className="absolute inset-0 h-full w-full object-cover"
      />
      {src && (
        <video
          ref={ref}
          src={src}
          poster={poster}
          muted
          loop
          playsInline
          autoPlay
          preload="auto"
          disablePictureInPicture
          onCanPlayThrough={() => setReady(true)}
          onPlaying={() => setReady(true)}
          className={cn(
            "absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ease-out",
            ready ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </div>
  );
}

export default BackgroundHeroVideo;
