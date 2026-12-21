import { cn } from "../lib/cn";

export type SkeletonShape = "line" | "circle" | "card" | "row" | "node" | "table";

export interface SkeletonProps {
  shape?: SkeletonShape;
  width?: string | number;
  height?: string | number;
  count?: number;
  className?: string;
}

const SHAPE_CLASS: Record<SkeletonShape, string> = {
  line: "h-4 w-full rounded-[8px]",
  circle: "size-12 rounded-full",
  card: "h-[120px] w-full rounded-[var(--radius-card)]",
  row: "h-[var(--row-h,64px)] w-full rounded-[var(--radius-ctl)]",
  node: "size-[64px] rounded-full",
  table: "h-[240px] w-full rounded-[var(--radius-card)]",
};

/**
 * Compositor-only skeleton placeholder (`transform: translateX` sweep, CLS = 0).
 * Static under `prefers-reduced-motion: reduce`.
 */
export function Skeleton({
  shape = "line",
  width,
  height,
  count = 1,
  className,
}: SkeletonProps) {
  const items = Array.from({ length: Math.max(1, count) });
  return (
    <>
      {items.map((_, idx) => (
        <div
          key={idx}
          aria-hidden="true"
          style={{ width, height }}
          className={cn("ru-animate-skeleton", SHAPE_CLASS[shape], className)}
        />
      ))}
    </>
  );
}

/** Accessible screen-reader polite announcement paired with skeleton screens. */
export function LoadingAnnouncement({ label = "กำลังโหลดข้อมูล…" }: { label?: string }) {
  return (
    <span role="status" aria-live="polite" className="sr-only">
      {label}
    </span>
  );
}
