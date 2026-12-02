import { useCallback, useEffect, type RefObject } from "react";

/** Take a muted video element and make sure the muted *attribute* exists (React only sets the property). */
export function markMuted(el: HTMLVideoElement | null): void {
  if (!el) return;
  el.defaultMuted = true;
  el.setAttribute("muted", "");
  el.muted = true;
}

interface Options {
  /** Changes whenever the <video> element is (re)mounted so listeners rebind. */
  resetKey: string | number;
  /** Another source is available to try if this one stalls. */
  canFallBack?: boolean;
  /** Called when the current source never gets going. */
  onStall?: () => void;
  /** Give a stalled source this long before moving on (ms). */
  stallMs?: number;
}

/**
 * Play while `shouldPlay`, pause otherwise, and recover from refused autoplay.
 *
 * Autoplay can be refused (iOS Low Power Mode, data saver, strict browser policy). The caller keeps its
 * poster visible until `playing` fires; here we retry on the first user gesture and whenever data arrives.
 * If the source never starts (e.g. a browser claims AV1 support but cannot decode it) `onStall` fires.
 */
export function useResilientPlay(
  ref: RefObject<HTMLVideoElement>,
  shouldPlay: boolean,
  { resetKey, canFallBack = false, onStall, stallMs = 6000 }: Options,
): void {
  const tryPlay = useCallback(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = true;
    const p = v.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  }, [ref]);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (!shouldPlay) {
      v.pause();
      return;
    }
    tryPlay();

    const gestures = ["pointerdown", "touchstart", "keydown", "scroll", "click"] as const;
    const onGesture = () => {
      if (ref.current?.paused) tryPlay();
      else offGestures();
    };
    const offGestures = () => gestures.forEach((g) => window.removeEventListener(g, onGesture, true));
    gestures.forEach((g) => window.addEventListener(g, onGesture, { capture: true, passive: true }));
    v.addEventListener("canplay", tryPlay);
    v.addEventListener("loadeddata", tryPlay);

    const watchdog = window.setTimeout(() => {
      const cur = ref.current;
      if (canFallBack && onStall && cur && cur.paused && cur.readyState < 3 && !cur.error) onStall();
    }, stallMs);

    return () => {
      offGestures();
      v.removeEventListener("canplay", tryPlay);
      v.removeEventListener("loadeddata", tryPlay);
      window.clearTimeout(watchdog);
    };
  }, [ref, shouldPlay, resetKey, canFallBack, onStall, stallMs, tryPlay]);
}
