import { LoadingAnnouncement, Screen, Skeleton } from "@/components/mobile";

const cardClass =
  "rounded-[var(--radius-card)] border-[1.5px] border-clay-rim bg-surface p-5 shadow-[var(--shadow-card)]";

/**
 * CLS-0 placeholder shaped like `/practice` (header, weekly goal card,
 * voice coach card, and arcade section). Server-compatible.
 */
export function PracticeSkeleton() {
  return (
    <Screen>
      <header className="px-4 pt-[calc(var(--safe-top)+20px)] pb-3" aria-hidden="true">
        <Skeleton className="h-8 w-24 rounded-full" />
        <Skeleton className="mt-2 h-4 w-64 max-w-full rounded-full" />
      </header>
      <LoadingAnnouncement />
      <div className="flex flex-col gap-5 px-4 pb-8" aria-hidden="true">
        {/* Weekly Goal Card */}
        <div className={cardClass}>
          <div className="flex items-center gap-4">
            <Skeleton className="size-[76px] shrink-0 rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className="h-5 w-36 rounded-full" />
              <Skeleton className="h-4 w-48 max-w-full rounded-full" />
            </div>
          </div>
          <div className="mt-5 grid grid-cols-7 gap-2">
            {[0, 1, 2, 3, 4, 5, 6].map((index) => (
              <div key={index} className="flex flex-col items-center gap-1.5">
                <Skeleton className="h-14 w-full rounded-[10px]" />
                <Skeleton className="h-3 w-5 rounded-full" />
              </div>
            ))}
          </div>
        </div>

        {/* Voice Coach Card */}
        <div className={cardClass}>
          <div className="flex items-center gap-3">
            <Skeleton className="size-[72px] shrink-0 rounded-2xl" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className="h-5 w-24 rounded-full" />
              <Skeleton className="h-6 w-40 rounded-full" />
              <Skeleton className="h-4 w-32 rounded-full" />
            </div>
          </div>
          <Skeleton className="mt-4 h-[52px] w-full rounded-[var(--radius-ctl)]" />
        </div>

        {/* Arcade Review Section */}
        <div className="flex flex-col gap-3">
          <Skeleton className="h-6 w-44 rounded-full" />
          <div className="grid grid-cols-2 gap-3">
            {[0, 1, 2, 3].map((index) => (
              <div
                key={index}
                className="overflow-hidden rounded-[var(--radius-card)] border-[1.5px] border-clay-rim bg-surface"
              >
                <Skeleton className="aspect-[16/10] w-full rounded-none" />
                <div className="flex flex-col gap-1.5 p-3">
                  <Skeleton className="h-4 w-3/4 rounded-full" />
                  <Skeleton className="h-3 w-full rounded-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Screen>
  );
}
