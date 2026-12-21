import { cn } from "../lib/cn";

export interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * Tutor Advantage geometric rounded-square monogram mark.
 * Uses `--logo-bg` (#007352) and `--logo-fg` (#ffffff), constant across Light & Dark.
 */
export function BrandMark({ size = 32, className }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      role="img"
      aria-label="Tutor Advantage"
      className={cn(
        "shrink-0 rounded-[26%] dark:ring-1 dark:ring-white/15",
        className,
      )}
    >
      <rect width="120" height="120" rx="30" fill="var(--logo-bg)" />
      <path
        d="M28 40h34v10H50v38H40V50H28V40Zm40 48 16-48h10l16 48h-10.5l-3.2-10.5H81.7L78.5 88H68Zm16.5-20h9l-4.5-15-4.5 15Z"
        fill="var(--logo-fg)"
      />
    </svg>
  );
}
