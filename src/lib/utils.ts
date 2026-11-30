import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge needs to know the custom Paper Ledger type sizes (tailwind.config.ts fontSize),
 * otherwise it reads `text-meta`, `text-h2` etc. as text colors and drops them when a color class
 * like `text-primary` appears in the same cn() call.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["display", "h1", "h2", "h3", "h4", "body-lg", "body", "ui", "meta", "data-label"] }],
      "max-w": [{ "max-w": ["page", "prose", "auth"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
