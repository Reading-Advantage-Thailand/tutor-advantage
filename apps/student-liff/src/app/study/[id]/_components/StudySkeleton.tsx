import { AppBar, CardSkeleton, LoadingAnnouncement, Screen, Skeleton } from "@/components/mobile";
import { t } from "@/lib/i18n";

export function StudySkeleton() {
  return (
    <Screen>
      <LoadingAnnouncement />
      <AppBar title={t("study.appBarTitle")} back fallbackHref="/progress" />
      <div aria-hidden="true" className="flex flex-col gap-4 px-4 pt-3 pb-8">
        <div className="flex gap-2 overflow-hidden">
          <Skeleton className="h-9 w-28 shrink-0 rounded-full" />
          <Skeleton className="h-9 w-32 shrink-0 rounded-full" />
          <Skeleton className="h-9 w-28 shrink-0 rounded-full" />
        </div>
        <CardSkeleton lines={3} />
        <CardSkeleton lines={3} />
        <CardSkeleton lines={4} />
        <CardSkeleton lines={3} />
      </div>
    </Screen>
  );
}
