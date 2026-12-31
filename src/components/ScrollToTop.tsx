import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const STORAGE_KEY = "ch-scroll-positions";
const MAX_ENTRIES = 50;
const RESTORE_TIMEOUT_MS = 2000;

function readPositions(): Record<string, number> {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function savePosition(map: Record<string, number>, entry: string, y: number) {
  delete map[entry];
  map[entry] = y;
  const keys = Object.keys(map);
  if (keys.length > MAX_ENTRIES) delete map[keys[0]];
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Storage full or blocked: restore still works for this tab session in memory.
  }
}

/**
 * A new page starts at the top. Back and Forward return to where you were on that page.
 * Lists load after the route renders, so the restore waits (briefly) for the page to grow
 * tall enough, and gives up as soon as the visitor scrolls on their own.
 */
const ScrollToTop = () => {
  const { pathname, search, key: routerKey } = useLocation();
  // The first page of a visit has no history key ("default"), so name it by its URL.
  const key = routerKey === "default" ? `default:${pathname}${search}` : routerKey;
  const navType = useNavigationType();
  const positions = useRef<Record<string, number>>(readPositions());
  const prevPath = useRef(pathname);
  const mounted = useRef(false);

  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  }, []);

  // Remember where the current history entry is scrolled to. The key lives in a ref that the
  // layout effect updates before the browser fires any scroll for the new page.
  const keyRef = useRef(key);
  useEffect(() => {
    let timer = 0;
    const onScroll = () => {
      window.clearTimeout(timer);
      const entry = keyRef.current;
      const y = window.scrollY;
      timer = window.setTimeout(() => savePosition(positions.current, entry, y), 100);
      positions.current[entry] = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  useLayoutEffect(() => {
    keyRef.current = key;
    const pathChanged = pathname !== prevPath.current;
    prevPath.current = pathname;

    if (navType !== "POP") {
      mounted.current = true;
      if (pathChanged) window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      savePosition(positions.current, key, window.scrollY);
      return;
    }

    // A fresh visit (or a typed URL) starts where the browser puts it; only Back/Forward restores.
    const firstRender = !mounted.current;
    mounted.current = true;
    const target = positions.current[key];
    if (target === undefined || (firstRender && routerKey === "default")) return;

    let frame = 0;
    const started = performance.now();
    const stop = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("keydown", stop);
      window.removeEventListener("pointerdown", stop);
    };
    const step = () => {
      const reachable = document.documentElement.scrollHeight - window.innerHeight >= target;
      window.scrollTo({ top: target, left: 0, behavior: "instant" });
      if (reachable || performance.now() - started > RESTORE_TIMEOUT_MS) return stop();
      frame = requestAnimationFrame(step);
    };
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchstart", stop, { passive: true });
    window.addEventListener("keydown", stop);
    window.addEventListener("pointerdown", stop);
    step();
    return stop;
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
};

export default ScrollToTop;
