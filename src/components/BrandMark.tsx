import ogMark from '../assets/og-mark.png';

interface BrandMarkProps {
  className?: string;
}

/** The approved crystal OG artwork, used wherever the old flat text badge sat. */
export function BrandMark({ className = '' }: BrandMarkProps) {
  return (
    <img
      src={ogMark}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`pointer-events-none size-full select-none rounded-[inherit] object-cover ${className}`}
    />
  );
}
