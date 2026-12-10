"use client";

import { use, useState } from "react";
import Link from "next/link";
import { isStorytimeBook } from "@tutor-advantage/shared-config/dist/storytimeCatalog";
import { ChevronDown, ChevronRight, DoorOpen, LifeBuoy, SearchX } from "lucide-react";
import { toast } from "sonner";
import AssessmentPanel from "@/components/AssessmentPanel";
import { BottomActionBar, ErrorState, Notice, Screen, StatusScreen } from "@/components/mobile";
import { useLiff } from "@/components/providers/LiffProvider";
import { buttonVariants } from "@/components/ui/button";
import { useCachedResource } from "@/lib/cachedResource";
import {
  classArticlesResourceKey,
  classAttendanceResourceKey,
  classDetailResourceKey,
  classReviewResourceKey,
  classifyClassLoadError,
  deriveClassAccess,
  getClassPrimaryAction,
  resolveSelectedCycleId,
  type ClassPrimaryAction,
} from "@/lib/classAccess";
import { formatTHB } from "@/lib/format";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { LiffStartupError } from "../_components/LiffStartupError";
import { HeroOverlap, classLevelTone } from "@/components/mobile/Hero";
import { AttendanceSection, type AttendanceState } from "./_components/AttendanceSection";
import { ClassDetailAppBar, ClassDetailSkeleton } from "./_components/ClassDetailSkeleton";
import { ClassHero } from "./_components/ClassHero";
import { BenefitsSection, SeatsSection, TutorSection } from "./_components/InfoSections";
import { CoursePreviewSection, LessonsSection, type ArticlesState } from "./_components/Lessons";
import { ReviewCard } from "./_components/ReviewCard";
import { CalendarSheet, NextSessionCard, ScheduleSection } from "./_components/ScheduleSections";
import { fetchClassArticles, fetchClassAttendance, fetchClassDetail, fetchClassReview } from "./_components/classDetailData";
import type { ClassArticleDetail, ClassDetail, MyClassAttendance, TutorReview } from "./_components/types";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ cycleId?: string | string[]; bookCode?: string | string[] }>;
}

function PriceBlock({ label, price }: { label: string; price: number }) {
  return (
    <div className="min-w-0 shrink-0">
      <p className="text-xs leading-[1.5] font-medium text-fg-muted">{label}</p>
      <p className="text-xl leading-[1.3] font-semibold text-fg tabular-nums">
        {price === 0 ? t("classes.free") : formatTHB(price)}
      </p>
    </div>
  );
}

/** Sticky bottom bar, the screen's one primary (lg 56): upgrade (price + next book) · enter the class · enroll (price + CTA). */
function PrimaryActionBar({ action }: { action: ClassPrimaryAction }) {
  const cta = cn(buttonVariants({ variant: "brand", size: "cta-lg" }), "min-w-0 flex-1");
  if (action.kind === "upgrade") {
    return (
      <BottomActionBar>
        <PriceBlock label={t("classes.detail.upgradePriceLabel")} price={action.price} />
        <Link href={action.href} id="btn-upgrade-class" className={cta}>
          {`${t("classes.detail.upgradeNextBookPrefix")} ${action.cycleSequence}`}
        </Link>
      </BottomActionBar>
    );
  }
  if (action.kind === "enter") {
    return (
      <BottomActionBar>
        <Link href={action.href} id="btn-enter-class" className={cta}>
          <DoorOpen aria-hidden="true" />
          {t("classes.detail.enterClass")}
        </Link>
      </BottomActionBar>
    );
  }
  return (
    <BottomActionBar>
      <PriceBlock label={t("classes.detail.priceLabel")} price={action.price} />
      <Link href={action.href} id="btn-enroll-class" className={cta}>
        {action.pendingPayment ? t("classes.detail.continuePayment") : t("classes.detail.enrollNow")}
      </Link>
    </BottomActionBar>
  );
}

export default function ClassDetailPage({ params, searchParams }: PageProps) {
  const { id } = use(params);
  const { cycleId: requestedCycle, bookCode } = use(searchParams);
  const { liff, isReady, error: liffError, profile } = useLiff();
  const userId = profile?.userId;
  const [userSelectedCycleId, setUserSelectedCycleId] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);

  const detail = useCachedResource<{ class: ClassDetail }>(
    userId && id ? classDetailResourceKey(userId, id) : null,
    () => fetchClassDetail(id),
    { enabled: isReady },
  );
  const cls = detail.data?.class ?? null;
  const initialCycle = typeof requestedCycle === "string" ? requestedCycle : null;
  const selectedCycleId = cls
    ? resolveSelectedCycleId(cls, userSelectedCycleId ?? initialCycle, typeof bookCode === "string" ? bookCode : undefined)
    : "";
  const access = cls ? deriveClassAccess(cls, selectedCycleId) : null;

  // Lessons of the selected book; a locked book is never requested (as before).
  const isStorytime = isStorytimeBook(access?.selectedCycle?.bookCode ?? cls?.bookCode);
  const articlesRequested = Boolean(cls && access && !access.selectedCycleLocked && !isStorytime);
  const articlesResource = useCachedResource<ClassArticleDetail[]>(
    userId && articlesRequested ? classArticlesResourceKey(userId, id, selectedCycleId) : null,
    () => fetchClassArticles(id, selectedCycleId),
    { enabled: isReady },
  );
  const articles: ArticlesState = {
    data: articlesResource.data,
    error: articlesResource.error,
    isLoading: articlesResource.isLoading,
    isValidating: articlesResource.isValidating,
    refetch: () => void articlesResource.refetch(),
  };

  const reviewResource = useCachedResource<{ review: TutorReview | null }>(
    userId && access?.canReview ? classReviewResourceKey(userId, id) : null,
    () => fetchClassReview(id),
    { enabled: isReady },
  );

  const attendanceResource = useCachedResource<MyClassAttendance>(
    userId && cls?.isEnrolled ? classAttendanceResourceKey(userId, id) : null,
    () => fetchClassAttendance(id),
    { enabled: isReady },
  );
  const attendance: AttendanceState = {
    data: attendanceResource.data,
    error: attendanceResource.error,
    isLoading: attendanceResource.isLoading,
    isValidating: attendanceResource.isValidating,
    refetch: () => void attendanceResource.refetch(),
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/classes/${id}`;
    try {
      if (liff?.isInClient() && liff.isApiAvailable("shareTargetPicker")) {
        await liff.shareTargetPicker([{ type: "text", text: `${cls?.name ?? ""}\n${shareUrl}` }]);
      } else if (navigator.share) {
        await navigator.share({ title: cls?.name ?? "", url: shareUrl });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        toast.success(t("classes.detail.shareSuccess"));
      }
    } catch (error) {
      // Closing the system share sheet is not a failure.
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error(t("classes.detail.shareFailed"));
    }
  };

  if (!isReady || detail.isLoading) return <ClassDetailSkeleton />;

  if (liffError || !profile) {
    return (
      <Screen>
        <ClassDetailAppBar />
        <div className="px-4 pt-4">
          <LiffStartupError card />
        </div>
      </Screen>
    );
  }

  if (!cls || !access) {
    const kind = classifyClassLoadError(detail.error);
    return (
      <Screen>
        <ClassDetailAppBar />
        {kind === "notFound" ? (
          <StatusScreen
            icon={SearchX}
            tone="neutral"
            variant="notFound"
            title={t("classes.detail.notFound")}
            description={t("classes.detail.notFoundDescription")}
            primaryAction={
              <Link href="/classes" className={buttonVariants({ variant: "brand", size: "cta" })}>
                {t("classes.detail.backToClasses")}
              </Link>
            }
          />
        ) : (
          <div className="px-4 pt-4">
            <ErrorState
              card
              title={t("classes.detail.loadErrorTitle")}
              kind={kind === "offline" ? "offline" : "error"}
              onRetry={() => void detail.refetch()}
              retrying={detail.isValidating}
            />
          </div>
        )}
      </Screen>
    );
  }

  const primaryAction = getClassPrimaryAction(cls, access);
  const openCalendar = () => setCalendarOpen(true);
  const showStorytime = Boolean(isStorytime && selectedCycleId && access.canReadSelectedCycle);
  const tone = showStorytime || isStorytimeBook(cls.bookCode) ? "brand" : classLevelTone(cls.cefr);
  const lessons = (
    <LessonsSection
      cls={cls}
      access={access}
      selectedCycleId={selectedCycleId}
      onSelectCycle={setUserSelectedCycleId}
      articles={articles}
    />
  );
  const classDetails = (
    <>
      <AttendanceSection attendance={attendance} />
      <TutorSection cls={cls} />
      <Link
        href={`/support/new?category=CLASS&classId=${encodeURIComponent(id)}`}
        className="pressable flex min-h-14 items-center justify-between gap-3 rounded-[var(--radius-card)] border border-hairline bg-surface px-4 py-3 text-sm font-semibold text-fg shadow-[var(--shadow-card)] hover:bg-row-hover"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <LifeBuoy aria-hidden="true" className="size-4 shrink-0 text-brand-fg" />
          <span className="truncate">แจ้งปัญหาการสอน / ขอเปลี่ยนผู้สอน</span>
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-fg-muted" />
      </Link>
    </>
  );

  return (
    <Screen>
      <ClassDetailAppBar onShare={handleShare} tone={tone} />
      <ClassHero cls={cls} tone={tone} compact={showStorytime} />

      <HeroOverlap>
        {cls.isEnrolled ? (
          <>
            {showStorytime && lessons}
            {access.canReview ? (
              <ReviewCard
                classId={id}
                review={reviewResource.data?.review ?? null}
                loading={reviewResource.isLoading}
                onSaved={(review) => reviewResource.mutate({ review })}
              />
            ) : null}

            {access.needsUpgrade && access.activeCycle ? (
              <Notice
                tone="warning"
                title={t("classes.detail.newBookTitle")}
                description={`${access.activeCycle.title} ${t("classes.detail.newBookDescriptionSuffix")}`}
              />
            ) : null}

            <NextSessionCard cls={cls} onAddToCalendar={openCalendar} />

            {!showStorytime && lessons}

            {selectedCycleId && access.canReadSelectedCycle && !isStorytime ? (
              <AssessmentPanel key={selectedCycleId} cycleId={selectedCycleId} classId={id} />
            ) : null}

            {showStorytime ? (
              <details className="group border-t border-hairline">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-lg py-2 text-sm font-semibold text-fg-muted [&::-webkit-details-marker]:hidden">
                  ประวัติการเข้าเรียนและข้อมูลครู
                  <ChevronDown aria-hidden="true" className="size-5 shrink-0 group-open:rotate-180" />
                </summary>
                <div className="flex flex-col gap-5 pt-2">{classDetails}</div>
              </details>
            ) : classDetails}
          </>
        ) : (
          <>
            {cls.enrollmentStatus === "PENDING_PAYMENT" && cls.saleAvailable !== false ? (
              <Notice
                tone="info"
                title={t("classes.detail.pendingPaymentTitle")}
                description={t("classes.detail.pendingPaymentDescription")}
              />
            ) : null}
            <ScheduleSection cls={cls} onAddToCalendar={openCalendar} />
            <SeatsSection cls={cls} />
            <BenefitsSection cls={cls} />
            <CoursePreviewSection cls={cls} articles={articles} articlesRequested={articlesRequested} />
            <TutorSection cls={cls} />
          </>
        )}
      </HeroOverlap>

      {!(showStorytime && primaryAction.kind === "enter") && (cls.isEnrolled || cls.saleAvailable !== false) &&
        !(access.selectedCycleLocked && access.selectedCycle?.saleAvailable === false) ? (
        <PrimaryActionBar action={primaryAction} />
      ) : null}
      <CalendarSheet cls={cls} liff={liff} open={calendarOpen} onOpenChange={setCalendarOpen} />
    </Screen>
  );
}
