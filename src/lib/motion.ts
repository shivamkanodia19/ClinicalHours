/**
 * Motion presets for ClinicalHours (motion/react v12).
 * Docs: docs/revamp/design-system.md#motion
 *
 * Rules:
 *  - Small offsets (8–16px), 0.4–0.6s, ease [0.22, 1, 0.36, 1]. No bounce/overshoot.
 *  - Reveal-on-scroll runs once.
 *  - Under prefers-reduced-motion everything renders in its final state.
 *  - If IntersectionObserver is unavailable, content renders visible (never stuck at opacity 0).
 *
 * The <Reveal> / <RevealGroup> / <RevealItem> components live in
 * src/components/layout/Reveal.tsx (this file stays JSX-free).
 */
import type { Transition, Variants } from "motion/react";

export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const DURATION = {
  fast: 0.2,
  base: 0.45,
  slow: 0.6,
} as const;

export const transition: Transition = { duration: DURATION.base, ease: EASE_OUT };

/** Fade + rise. Pass a custom offset with `fadeUpBy(16)`. */
export const fadeUpBy = (y = 12, duration: number = DURATION.base): Variants => ({
  hidden: { opacity: 0, y },
  visible: { opacity: 1, y: 0, transition: { duration, ease: EASE_OUT } },
});

export const fadeUp: Variants = fadeUpBy(12);

export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: DURATION.base, ease: EASE_OUT } },
};

export const scaleIn: Variants = {
  hidden: { opacity: 0, scale: 0.98 },
  visible: { opacity: 1, scale: 1, transition: { duration: DURATION.base, ease: EASE_OUT } },
};

/** Container that staggers its children's `hidden → visible` variants. */
export const stagger = (staggerChildren = 0.06, delayChildren = 0): Variants => ({
  hidden: {},
  visible: { transition: { staggerChildren, delayChildren } },
});

/** Default viewport options for whileInView reveals. */
export const VIEWPORT = { once: true, amount: 0.15, margin: "0px 0px -8% 0px" } as const;

/** True when IntersectionObserver exists (whileInView can fire). */
export const canObserve = (): boolean =>
  typeof window !== "undefined" && "IntersectionObserver" in window;
