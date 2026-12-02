/**
 * Source selection for the re-encoded clips in /public/media.
 *
 * Every clip NAME ships as:
 *   NAME.av1.mp4    AV1 (up to 4K), faststart
 *   NAME.mp4        H.264 high quality, faststart
 *   NAME.720.mp4    H.264 720p (phones, Save-Data, slow networks)
 *   NAME.poster.jpg first frame
 */

export const AV1_TYPE = 'video/mp4; codecs="av01.0.08M.08"';
export const H264_TYPE = "video/mp4";

export interface MediaSource {
  src: string;
  type: string;
}

export const posterFor = (name: string) => `/media/${name}.poster.jpg`;

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

const matches = (query: string) =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches;

/** True for small viewports, Save-Data, or 2G/3G connections. Use the 720p encode then. */
export function prefersLightMedia(): boolean {
  if (typeof window === "undefined") return false;
  if (matches("(max-width: 767px)")) return true;
  const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  if (conn?.saveData) return true;
  if (conn?.effectiveType && /(^|-)2g$|^3g$/.test(conn.effectiveType)) return true;
  return false;
}

export function prefersReducedMotion(): boolean {
  return matches("(prefers-reduced-motion: reduce)");
}

/** True when the browser asks for reduced data use (Save-Data / Lite mode). */
export function prefersSaveData(): boolean {
  if (typeof navigator === "undefined") return false;
  const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  return Boolean(conn?.saveData) || matches("(prefers-reduced-data: reduce)");
}

/** <source> list in priority order. The browser takes the first it can play. */
export function sourcesFor(name: string, light: boolean): MediaSource[] {
  if (light) return [{ src: `/media/${name}.720.mp4`, type: H264_TYPE }];
  return [
    { src: `/media/${name}.av1.mp4`, type: AV1_TYPE },
    { src: `/media/${name}.mp4`, type: H264_TYPE },
    { src: `/media/${name}.720.mp4`, type: H264_TYPE },
  ];
}

/**
 * Sources still worth trying after `failed` earlier ones errored or stalled.
 * Always keeps at least the last (most compatible) source so there is something to try.
 */
export function remainingSources(list: MediaSource[], failed: number): MediaSource[] {
  const skip = Math.max(0, Math.min(failed, list.length - 1));
  return list.slice(skip);
}

/** True when every source has failed, so the poster stays and we stop retrying. */
export function sourcesExhausted(list: MediaSource[], failed: number): boolean {
  return failed >= list.length;
}

let probe: HTMLVideoElement | null = null;

/** The URL the browser will actually pick from `sourcesFor` (mirrors <source> selection). */
export function resolvedSource(name: string, light: boolean): string {
  const list = sourcesFor(name, light);
  if (typeof document === "undefined") return list[list.length - 1].src;
  probe ??= document.createElement("video");
  const hit = list.find((s) => probe!.canPlayType(s.type) !== "");
  return (hit ?? list[list.length - 1]).src;
}

const prefetched = new Map<string, HTMLVideoElement>();

/**
 * Warm the HTTP cache for the next clip in a carousel without decoding it.
 * Uses a detached <video preload="auto">, which every browser fetches but never renders.
 * Also warms the poster so the swap never shows an empty frame.
 */
export function prefetchClip(name: string, light: boolean): void {
  if (typeof document === "undefined") return;
  const src = resolvedSource(name, light);
  if (prefetched.has(src)) return;
  const v = document.createElement("video");
  v.muted = true;
  v.preload = "auto";
  v.src = src;
  prefetched.set(src, v);
  const img = new Image();
  img.decoding = "async";
  img.src = posterFor(name);
}

/** Drop a prefetch handle once the visible player owns the clip. */
export function releasePrefetch(name: string, light: boolean): void {
  const src = resolvedSource(name, light);
  const v = prefetched.get(src);
  if (!v) return;
  v.removeAttribute("src");
  v.load();
  prefetched.delete(src);
}
