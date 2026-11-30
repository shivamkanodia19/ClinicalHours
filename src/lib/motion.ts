/**
 * Motion presets for ClinicalHours (Paper Ledger, spec section 9).
 * Docs: docs/revamp/design-system.md#motion
 *
 * Rules:
 *  - One duration (150ms) and one curve. 200ms for overlays entering.
 *  - Motion only signals a state change (save, log, open). No scroll-reveal fade-ups, no bounce.
 *  - Every animation ends at full opacity. The "hidden" state of the reveal variants is fully
 *    visible on purpose: if a whileInView trigger never fires (or fires halfway), content must not
 *    stay washed out.
 *
 * The <Reveal> / <RevealGroup> / <RevealItem> components live in
 * src/components/layout/Reveal.tsx (this file stays JSX-free).
 */
import type { Transition, Variants } from "motion/react";

/** cubic-bezier(0.2, 0, 0, 1), the same curve as --ease in index.css. */
export const EASE_OUT: [number, number, number, number] = [0.2, 0, 0, 1];
export const EASE = EASE_OUT;

export const DURATION = {
  fast: 0.15,
  base: 0.15,
  overlay: 0.2,
  /** Hours ring filling to a new value after logging. */
  ring: 0.4,
} as const;

export const transition: Transition = { duration: DURATION.base, ease: EASE_OUT };

/**
 * Retired scroll reveals. Kept so old imports compile. Both states are fully visible, so nothing
 * can get stuck at partial opacity.
 */
export const fadeUpBy = (_y = 0, duration: number = DURATION.base): Variants => ({
  hidden: { opacity: 1, y: 0 },
  visible: { opacity: 1, y: 0, transition: { duration, ease: EASE_OUT } },
});

export const fadeUp: Variants = fadeUpBy();

export const fadeIn: Variants = {
  hidden: { opacity: 1 },
  visible: { opacity: 1, transition: { duration: DURATION.base, ease: EASE_OUT } },
};

export const scaleIn: Variants = {
  hidden: { opacity: 1, scale: 1 },
  visible: { opacity: 1, scale: 1, transition: { duration: DURATION.base, ease: EASE_OUT } },
};

/** Container variants for old staggered groups. No delay between children any more. */
export const stagger = (_staggerChildren = 0, _delayChildren = 0): Variants => ({
  hidden: {},
  visible: {},
});

/** State-change presets (use these for real feedback, not decoration). */
export const saveToggle = {
  initial: { scale: 0.9 },
  animate: { scale: 1 },
  transition: { duration: DURATION.base, ease: EASE_OUT },
} as const;

export const overlayEnter = {
  initial: { opacity: 0, scale: 0.98 },
  animate: { opacity: 1, scale: 1 },
  transition: { duration: DURATION.overlay, ease: EASE_OUT },
} as const;

/** Default viewport options for whileInView reveals. */
export const VIEWPORT = { once: true, amount: 0.15, margin: "0px 0px -8% 0px" } as const;

/** True when IntersectionObserver exists (whileInView can fire). */
export const canObserve = (): boolean =>
  typeof window !== "undefined" && "IntersectionObserver" in window;
