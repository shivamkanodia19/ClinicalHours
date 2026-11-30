import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { DEFAULT_RANGE, resolveRange, type RangeState, type ResolvedRange } from "./timeRanges";

const STORAGE_KEY = "ch_analytics_range";

interface RangeContextValue {
  state: RangeState;
  range: ResolvedRange;
  setRange: (next: RangeState) => void;
  /** Re-anchor "now" so presets include the latest data. */
  refresh: () => void;
}

const RangeContext = createContext<RangeContextValue | null>(null);

function readStored(): RangeState {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_RANGE;
    const parsed = JSON.parse(raw) as RangeState;
    if (parsed && ["7d", "30d", "90d", "custom"].includes(parsed.preset)) return parsed;
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_RANGE;
}

/** Shared date range for every analytics page (kept while navigating the hub). */
export function AnalyticsRangeProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<RangeState>(readStored);
  const [anchor, setAnchor] = useState(() => Date.now());

  const setRange = useCallback((next: RangeState) => {
    setState(next);
    setAnchor(Date.now());
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
  }, []);

  const refresh = useCallback(() => setAnchor(Date.now()), []);

  const range = useMemo(() => resolveRange(state, new Date(anchor)), [state, anchor]);

  const value = useMemo(() => ({ state, range, setRange, refresh }), [state, range, setRange, refresh]);
  return <RangeContext.Provider value={value}>{children}</RangeContext.Provider>;
}

export function useAnalyticsRange(): RangeContextValue {
  const ctx = useContext(RangeContext);
  if (!ctx) {
    // Rendered outside the layout (shouldn't happen); fall back to defaults.
    const range = resolveRange(DEFAULT_RANGE);
    return { state: DEFAULT_RANGE, range, setRange: () => {}, refresh: () => {} };
  }
  return ctx;
}
