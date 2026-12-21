import { AppBar, BottomActionBar, LoadingAnnouncement, Screen, Skeleton } from "@/components/mobile";
import { t } from "@/lib/i18n";
import { CheckoutStepper } from "./CheckoutStepper";
import { OrderSummarySkeleton } from "./OrderSummaryCard";

/**
 * Method-screen placeholder in the final layout. Used by payment/loading.tsx
 * and the page's Suspense fallback (search params not read yet).
 */
export function PaymentSkeleton() {
  return (
    <Screen>
      <AppBar title={t("payment.select.title")} back fallbackHref="/classes" />
      <CheckoutStepper currentStep={2} className="mx-auto w-full max-w-2xl" />
      <LoadingAnnouncement />
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pt-4 pb-6" aria-hidden="true">
        <OrderSummarySkeleton />
        <div className="flex flex-col gap-3 pt-1">
          <Skeleton className="h-6 w-40 rounded-full" />
          {Array.from({ length: 2 }, (_, index) => (
            <div
              key={index}
              className="flex min-h-[84px] items-center gap-3.5 rounded-[var(--radius-card)] border-2 border-clay-rim bg-surface p-4"
            >
              <Skeleton className="size-14 shrink-0 rounded-[18px]" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-1/2 rounded-full" />
                <Skeleton className="h-3 w-2/3 rounded-full" />
              </div>
              <Skeleton className="size-7 shrink-0 rounded-full" />
            </div>
          ))}
        </div>
      </div>
      <BottomActionBar>
        <div className="mx-auto flex w-full max-w-2xl">
          <Skeleton className="h-14 flex-1 rounded-[20px]" />
        </div>
      </BottomActionBar>
    </Screen>
  );
}
