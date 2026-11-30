import { cn } from "@/lib/utils";
import { SCREEN_HEIGHT, SCREEN_WIDTH, type ProductScreen } from "./screens";

interface ProductScreenshotProps {
  screen: ProductScreen;
  /** Rendered width hint for the browser's srcset choice. */
  sizes?: string;
  className?: string;
}

/**
 * A real screenshot of the app in a plain 1px frame. Width and height are set so the frame
 * reserves its space before the image loads (no layout shift).
 */
export function ProductScreenshot({
  screen,
  sizes = "(min-width: 1024px) 760px, 100vw",
  className,
}: ProductScreenshotProps) {
  const base = `/media/screens/${screen.name}`;
  return (
    <figure className={cn("overflow-hidden rounded-lg border border-border bg-surface", className)}>
      <img
        src={`${base}.jpg`}
        srcSet={`${base}-1440.jpg 1440w, ${base}.jpg ${SCREEN_WIDTH}w`}
        sizes={sizes}
        alt={screen.alt}
        width={SCREEN_WIDTH}
        height={SCREEN_HEIGHT}
        loading="lazy"
        decoding="async"
        className="block h-auto w-full"
      />
    </figure>
  );
}

export default ProductScreenshot;
