interface AuroraBackgroundProps {
  variant?: "page" | "section";
  intensity?: "subtle" | "default";
  grid?: boolean;
  className?: string;
}

/**
 * Retired. Paper Ledger has no glows or gradient backgrounds (spec 1.4). The page background is
 * the flat --background token, so this renders nothing. Kept so old imports compile.
 */
export function AuroraBackground(_props: AuroraBackgroundProps) {
  return null;
}

export default AuroraBackground;
