import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { markMuted, useResilientPlay } from "./useResilientPlay";
import { cn } from "@/lib/utils";
import {
  posterFor,
  prefersLightMedia,
  prefersReducedMotion,
  releasePrefetch,
  remainingSources,
  sourcesExhausted,
  sourcesFor,
} from "./mediaSources";

export interface SmartVideoProps {
  /** Clip base name in /public/media, e.g. "human-1". */
  name: string;
  /** CSS aspect-ratio of the box (reserves space so nothing shifts). Default "16 / 9". */
  aspectRatio?: string;
  /** Play when visible. Set false to hold on the current frame (e.g. inactive carousel slide). */
  active?: boolean;
  /** Loop the clip (default true). Carousels pass false and advance on `onEnded`. */
  loop?: boolean;
  /** Above-the-fold: poster loads with high priority and the video mounts immediately. */
  priority?: boolean;
  /** object-fit for poster and video (default "cover"). */
  fit?: "cover" | "contain";
  /** Accessible description of what the clip shows. Omit for purely decorative clips. */
  label?: string;
  className?: string;
  style?: CSSProperties;
  /** Show the poster only and never mount the <video> (e.g. Save-Data on a decorative hero). */
  posterOnly?: boolean;
  /** CSS object-position for poster and video, e.g. "center 30%". */
  objectPosition?: string;
  /** Fires on timeupdate with 0..1 progress. */
  onProgress?: (fraction: number) => void;
  onEnded?: () => void;
}

/**
 * Performance-first muted autoplay video.
 *
 * - Poster <img> renders immediately inside a fixed aspect-ratio box: no black frame, no CLS.
 * - The <video> is only mounted when the box nears the viewport; until then no bytes are fetched.
 * - Sources: AV1, then H.264, then 720p H.264. Phones, Save-Data and 2G/3G get the 720p H.264 encode only.
 * - Plays only while at least a quarter visible and `active`; pauses off-screen.
 * - The video fades in over the poster once frames are decoding.
 * - prefers-reduced-motion or `posterOnly`: poster only, the video is never mounted.
 */
export function SmartVideo({
  name,
  aspectRatio = "16 / 9",
  active = true,
  loop = true,
  priority = false,
  fit = "cover",
  label,
  className,
  style,
  posterOnly = false,
  objectPosition,
  onProgress,
  onEnded,
}: SmartVideoProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [prefersStill] = useState(prefersReducedMotion);
  const reduce = prefersStill || posterOnly;
  const [light] = useState(prefersLightMedia);
  const [near, setNear] = useState(priority);
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  // How many sources have failed (network error, decode error or stall). Skipped on remount.
  const [failed, setFailed] = useState(0);

  // Mount the <video> when within ~1 viewport; track ≥25% visibility for play/pause.
  useEffect(() => {
    if (reduce) return;
    const el = boxRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      setVisible(true);
      return;
    }
    const nearObs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNear(true);
          nearObs.disconnect();
        }
      },
      { rootMargin: "100% 0px" },
    );
    const visObs = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      threshold: 0.25,
    });
    nearObs.observe(el);
    visObs.observe(el);
    return () => {
      nearObs.disconnect();
      visObs.disconnect();
    };
  }, [reduce]);

  // Pause when the tab is hidden.
  const [pageVisible, setPageVisible] = useState(
    () => typeof document === "undefined" || document.visibilityState !== "hidden",
  );
  useEffect(() => {
    const onVis = () => setPageVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const shouldPlay = near && visible && active && pageVisible;

  const allSources = sourcesFor(name, light);
  const dead = sourcesExhausted(allSources, failed);
  const sources = remainingSources(allSources, failed);
  const canFallBack = sources.length > 1;

  const failSource = useCallback(() => {
    setReady(false);
    setFailed((n) => n + 1);
  }, []);

  useResilientPlay(videoRef, shouldPlay, { resetKey: `${near}-${failed}`, canFallBack, onStall: failSource });

  const fitClass = fit === "cover" ? "object-cover" : "object-contain";

  return (
    <div
      ref={boxRef}
      className={cn("relative overflow-hidden bg-surface", className)}
      style={{ aspectRatio, ...style }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <img
        src={posterFor(name)}
        alt=""
        aria-hidden="true"
        decoding="async"
        loading={priority ? "eager" : "lazy"}
        // React 18 only forwards the lowercase attribute without a warning.
        {...({ fetchpriority: priority ? "high" : "auto" } as Record<string, string>)}
        draggable={false}
        className={cn("absolute inset-0 h-full w-full select-none", fitClass)}
        style={objectPosition ? { objectPosition } : undefined}
      />
      {!reduce && near && !dead && (
        <video
          key={failed}
          ref={(el) => {
            videoRef.current = el;
            markMuted(el);
          }}
          muted
          playsInline
          loop={loop}
          autoPlay={shouldPlay}
          preload={active ? "auto" : "metadata"}
          disablePictureInPicture
          disableRemotePlayback
          tabIndex={-1}
          aria-hidden="true"
          poster={posterFor(name)}
          onPlaying={() => {
            setReady(true);
            releasePrefetch(name, light);
          }}
          onTimeUpdate={
            onProgress
              ? (e) => {
                  const v = e.currentTarget;
                  if (v.duration > 0) onProgress(v.currentTime / v.duration);
                }
              : undefined
          }
          onEnded={onEnded}
          onError={failSource}
          className={cn(
            "absolute inset-0 h-full w-full transition-opacity duration-500 ease-ledger",
            fitClass,
            ready ? "opacity-100" : "opacity-0",
          )}
          style={objectPosition ? { objectPosition } : undefined}
        >
          {sources.map((s) => (
            // The video's own error event only fires when the LAST source fails to load.
            <source
              key={s.src}
              src={s.src}
              type={s.type}
              onError={s === sources[sources.length - 1] ? failSource : undefined}
            />
          ))}
        </video>
      )}
    </div>
  );
}

export default SmartVideo;
