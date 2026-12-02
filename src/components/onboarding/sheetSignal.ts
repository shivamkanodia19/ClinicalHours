import { useSyncExternalStore } from "react";

/**
 * A tiny shared signal between the listing page and the compact setup sheet in PageShell:
 *  - `acted`: the student has done something on this page (saved, asked us to check), which is when the sheet may appear;
 *  - `open`: the sheet is on screen, so a survey card on the same page steps aside (never both at once).
 * Not persisted. `acted` resets whenever the page changes.
 */
interface SheetSignal {
  acted: boolean;
  open: boolean;
}

let state: SheetSignal = { acted: false, open: false };
const subscribers = new Set<() => void>();

function set(patch: Partial<SheetSignal>): void {
  const next = { ...state, ...patch };
  if (next.acted === state.acted && next.open === state.open) return;
  state = next;
  subscribers.forEach((f) => f());
}

/** Call when the student takes their first action on a page (save, ask to check, tell me). */
export const announceFirstAction = (): void => set({ acted: true });
export const resetFirstAction = (): void => set({ acted: false });
export const setSheetOpen = (open: boolean): void => set({ open });

const subscribe = (f: () => void) => {
  subscribers.add(f);
  return () => {
    subscribers.delete(f);
  };
};

export function useSheetSignal(): SheetSignal {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

/** For tests. */
export function resetSheetSignalForTests(): void {
  state = { acted: false, open: false };
  subscribers.clear();
}
