import type { CSSProperties } from "react";

/**
 * Chart series tokens for the analytics hub, scoped to the layout root.
 * They are the logo coral and sky stepped into the dark-surface data band
 * (OKLCH L 0.48–0.67, >= 3:1 on the card surface). Validated as a pair with
 * the dataviz palette validator: CVD ΔE 22.8, normal-vision ΔE 26.4.
 * Series 1 = coral (primary measure), series 2 = sky (comparison).
 */
export const CHART_TOKENS = {
  "--chart-1": "4 52% 60%",
  "--chart-2": "199 36% 66%",
} as CSSProperties;

export const SERIES = {
  1: "hsl(var(--chart-1))",
  2: "hsl(var(--chart-2))",
} as const;

export const AXIS = {
  tick: { fill: "hsl(var(--muted-foreground))", fontSize: 11 },
  line: "hsl(var(--border))",
  grid: "hsl(var(--border))",
};
