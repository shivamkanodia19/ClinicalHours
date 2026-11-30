import { useState } from 'react';
import { cn } from '@/lib/utils';

/** Token-based monogram tints (no hard-coded colors). */
const MONOGRAM_TINTS = [
  'border-primary/25 bg-primary/10 text-brand-soft',
  'border-indigo/25 bg-indigo/10 text-indigo',
  'border-info/25 bg-info/10 text-info',
] as const;

function hashName(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash);
}

interface HospitalLogoProps {
  logoUrl: string | null;
  hospitalName: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const sizeMap = {
  sm: 32,
  md: 48,
  lg: 64,
} as const;

const textSizeMap = {
  sm: 'text-sm',
  md: 'text-lg',
  lg: 'text-2xl',
} as const;

/** Organization logo, falling back to a calm tinted monogram when there is no image (or it fails). */
export default function HospitalLogo({
  logoUrl,
  hospitalName,
  size = 'md',
  className,
}: HospitalLogoProps) {
  const [imgError, setImgError] = useState(false);
  const px = sizeMap[size];
  const name = (hospitalName || '').trim();
  const letter = (name.replace(/^the\s+/i, '')[0] || '?').toUpperCase();
  const tint = MONOGRAM_TINTS[hashName(name) % MONOGRAM_TINTS.length];
  const showImage = !!logoUrl && !imgError;

  return (
    <div
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg border',
        // Most logos are dark artwork on transparent backgrounds, so images sit on a light tile.
        showImage ? 'border-border bg-foreground' : tint,
        className,
      )}
      style={{ width: px, height: px }}
    >
      {showImage ? (
        <img
          src={logoUrl!}
          alt=""
          width={px}
          height={px}
          className="h-full w-full object-contain p-1"
          loading="lazy"
          decoding="async"
          onError={() => setImgError(true)}
        />
      ) : (
        <span className={cn('select-none font-display font-semibold', textSizeMap[size])} aria-hidden="true">
          {letter}
        </span>
      )}
    </div>
  );
}
