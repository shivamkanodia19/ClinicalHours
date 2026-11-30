import { cn } from "@/lib/utils";

interface AuroraBackgroundProps {
  /** "page": fixed behind the whole viewport. "section": absolute, fills the nearest positioned parent. */
  variant?: "page" | "section";
  /** Glow strength. "subtle" for app pages, "default" for marketing heroes. */
  intensity?: "subtle" | "default";
  /** Fine 56px grid texture, faded toward the bottom. */
  grid?: boolean;
  className?: string;
}

/**
 * Pure-CSS layered radial glows in brand teal + indigo over the ink background.
 * GPU-cheap: static gradients only, no blur filters, no animation, no canvas.
 * Decorative (aria-hidden, pointer-events-none).
 */
export function AuroraBackground({
  variant = "page",
  intensity = "default",
  grid = false,
  className,
}: AuroraBackgroundProps) {
  const a = intensity === "subtle" ? 0.6 : 1;
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none inset-0 -z-10 overflow-hidden",
        variant === "page" ? "fixed" : "absolute",
        className,
      )}
    >
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: [
            `radial-gradient(60% 50% at 15% -5%, hsl(var(--primary) / ${0.16 * a}), transparent 70%)`,
            `radial-gradient(45% 40% at 90% 0%, hsl(var(--indigo) / ${0.12 * a}), transparent 70%)`,
            `radial-gradient(50% 45% at 50% 110%, hsl(var(--primary) / ${0.06 * a}), transparent 70%)`,
          ].join(", "),
        }}
      />
      {grid && <div className="absolute inset-0 bg-grid mask-radial" />}
    </div>
  );
}

export default AuroraBackground;
