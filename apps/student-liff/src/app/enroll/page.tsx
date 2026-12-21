"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BarChart2,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  DoorOpen,
  Home,
  Link2Off,
  Sparkles,
  TicketPercent,
  Users,
} from "lucide-react";
import { ReedyMascot } from "@tutor-advantage/ui";
import { toast } from "sonner";
import { Confetti } from "@/components/celebrate/Confetti";
import {
  BottomActionBar,
  Chip,
  ErrorState,
  IconTile,
  ListGroup,
  Notice,
  ProgressBar,
  Screen,
  StatusScreen,
  Surface,
  UserAvatar,
} from "@/components/mobile";
import { useLiff } from "@/components/providers/LiffProvider";
import { Button, buttonVariants } from "@/components/ui/button";
import { studentApi } from "@/lib/api";
import { invalidateResource, useCachedResource } from "@/lib/cachedResource";
import { getLevelTone, levelToneClass } from "@/lib/cefr";
import { classDetailResourceKey } from "@/lib/classAccess";
import { formatTHB, noOrphan } from "@/lib/format";
import { t, type I18nKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { CheckoutStepper } from "./_components/CheckoutStepper";
import { EnrollAppBar, EnrollSkeleton } from "./_components/EnrollSkeleton";
import { InfoRow } from "./_components/InfoRow";
import { buildEnrollmentSuccessAction } from "../payment/_components/checkoutHelpers";
import {
  buildEnrollLoginRedirect,
  buildEnrollPaymentHref,
  classifyEnrollError,
  getEnrollCtaKind,
  getEnrollSeatState,
  isRetryableEnrollLoadError,
  mapEnrollClassDetails,
  requestFreeEnrollment,
  type EnrollErrorKind,
} from "./_components/enrollFlow";

const ENROLL_ERROR_COPY: Record<EnrollErrorKind, I18nKey> = {
  classFull: "enroll.enrollErrors.classFull",
  classClosed: "enroll.enrollErrors.classClosed",
  linkInvalid: "enroll.enrollErrors.linkInvalid",
  demoExpired: "enroll.enrollErrors.demoExpired",
  notFound: "enroll.enrollErrors.notFound",
  ownClass: "enroll.enrollErrors.ownClass",
  generic: "enroll.enrollErrors.generic",
};

type EnrollDetailsResponse = {
  class: Parameters<typeof mapEnrollClassDetails>[0] & { bookCode?: string | null };
};

function BrowseClassesLink({
  variant = "brand",
  label = "ดูคลาสเรียนทั้งหมด",
}: {
  variant?: "brand" | "brandSoft";
  label?: string;
}) {
  return (
    <Link href="/courses" className={buttonVariants({ variant, size: variant === "brand" ? "cta" : "touch" })}>
      {label}
    </Link>
  );
}

function SupportLink() {
  return (
    <Link href="/support" className={buttonVariants({ variant: "outline", size: "touch" })}>
      แจ้งทีมงาน
    </Link>
  );
}

function EnrollContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { profile, isReady } = useLiff();

  const classId = searchParams.get("classId");
  const referralToken = searchParams.get("referralToken") ?? searchParams.get("token");

  const [enrolling, setEnrolling] = useState(false);
  const [freeEnrolled, setFreeEnrolled] = useState(false);
  // Synchronous double-submit guard (state updates are async).
  const enrollingRef = useRef(false);

  // classId wins over a referral token, as before. Requested only once the
  // student is signed in (a signed-out visitor is sent to /login first).
  const requestKey =
    profile && classId
      ? classDetailResourceKey(profile.userId, classId)
      : profile && referralToken
        ? `${profile.userId}:referral:${referralToken}`
        : null;
  const resource = useCachedResource<EnrollDetailsResponse>(
    requestKey,
    () => (classId ? studentApi.getClassDetails(classId) : studentApi.getReferralDetails(referralToken as string)),
    { enabled: isReady },
  );
  const classDetails = useMemo(() => (resource.data ? mapEnrollClassDetails(resource.data.class) : null), [resource.data]);

  useEffect(() => {
    if (isReady && !profile) {
      router.replace(buildEnrollLoginRedirect(searchParams.toString()));
    }
  }, [isReady, profile, router, searchParams]);

  const handleAction = async () => {
    if (!classDetails || enrollingRef.current) return;

    if (classDetails.price === 0) {
      enrollingRef.current = true;
      setEnrolling(true);
      try {
        const enrollment = await requestFreeEnrollment(studentApi, classDetails.classId, referralToken);
        if (enrollment.status === "ACTIVE") {
          // Home, Classes and Progress must show the new class right away.
          if (profile) invalidateResource(`${profile.userId}:`);
          setFreeEnrolled(true);
          enrollingRef.current = false;
          setEnrolling(false);
          return;
        }
      } catch (err) {
        console.warn("Enrollment failed:", err);
        toast.error(t(ENROLL_ERROR_COPY[classifyEnrollError(err)]));
        enrollingRef.current = false;
        setEnrolling(false);
        return;
      }
    }

    enrollingRef.current = true;
    setEnrolling(true);
    router.push(buildEnrollPaymentHref(classDetails.classId, referralToken));
  };

  /* ── Start-up / sign-in / loading ── */
  if (!isReady) return <EnrollSkeleton label={t("enroll.loadingPreparing")} />;
  if (!profile) return <EnrollSkeleton label={t("enroll.redirectingLogin")} />;

  if (!classId && !referralToken) {
    return (
      <Screen>
        <EnrollAppBar />
        <StatusScreen
          icon={Link2Off}
          tone="amber"
          mascot="oops"
          title={t("enroll.missingTitle")}
          description={t("enroll.errors.missingClass")}
          primaryAction={<BrowseClassesLink />}
          secondaryAction={<SupportLink />}
        />
      </Screen>
    );
  }

  if (resource.isLoading) return <EnrollSkeleton label={t("enroll.loadingClass")} />;

  if (!classDetails) {
    const kind = classifyEnrollError(resource.error);
    return (
      <Screen>
        <EnrollAppBar />
        {isRetryableEnrollLoadError(kind) ? (
          <div className="mx-auto w-full max-w-2xl px-4 pt-2">
            {/* Load errors sit in a normal card (patterns.md "Empty, error and loading"). */}
            <ErrorState
              card
              title={t("enroll.loadErrorTitle")}
              kind={resource.error instanceof TypeError ? "offline" : "error"}
              onRetry={() => void resource.refetch()}
              retrying={resource.isValidating}
            />
          </div>
        ) : (
          <StatusScreen
            icon={Link2Off}
            tone="amber"
            mascot="oops"
            title={t("enroll.cannotEnrollTitle")}
            description={t(ENROLL_ERROR_COPY[kind])}
            primaryAction={<BrowseClassesLink />}
            secondaryAction={<SupportLink />}
          />
        )}
      </Screen>
    );
  }

  /* ── Free demo enrollment celebration ── */
  if (freeEnrolled) {
    const bookCode = resource.data?.class?.bookCode ?? null;
    const nextAction = buildEnrollmentSuccessAction({
      classId: classDetails.classId,
      bookLabel: bookCode ?? classDetails.bookTitle,
      classTitle: classDetails.className,
    });
    return (
      <Screen>
        <Confetti intensity="big" origin={{ x: 0.5, y: 0.25 }} />
        <EnrollAppBar />
        <CheckoutStepper currentStep={1} completed className="mx-auto w-full max-w-2xl" />
        <div
          role="status"
          aria-live="polite"
          className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center px-4 pt-6 pb-6 text-center"
        >
          <ReedyMascot mood="cheer" size="lg" decorative />
          <h2 className="mt-4 font-heading text-2xl leading-[1.3] font-bold text-balance text-fg">
            ยินดีต้อนรับสู่ {noOrphan(classDetails.className)}
          </h2>
          <p className="mt-1.5 max-w-[320px] text-[15px] leading-[1.6] text-balance text-fg-muted">
            สมัครเรียนเรียบร้อยแล้ว พร้อมเริ่มบทเรียนแรกได้เลยนะ
          </p>
          <span
            data-reward-group="sunshine"
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full bg-accent-solid px-4 text-sm leading-none font-semibold text-on-accent shadow-[inset_0_0_0_1.5px_var(--accent-edge)]"
          >
            <Sparkles aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.4} />
            ปลดล็อกบทเรียนแล้ว
          </span>

          <div className="mt-5 w-full rounded-[var(--radius-card)] border-[1.5px] border-clay-rim bg-surface text-left shadow-[var(--shadow-card)]">
            <dl className="divide-y-[1.5px] divide-hairline px-5 py-1">
              <div className="flex min-h-12 items-center justify-between gap-4 py-2.5 text-[15px] leading-[1.6]">
                <dt className="shrink-0 text-fg-muted">{t("enroll.book")}</dt>
                <dd className="min-w-0 text-right font-semibold break-words text-fg">{classDetails.bookTitle}</dd>
              </div>
              <div className="flex min-h-12 items-center justify-between gap-4 py-2.5 text-[15px] leading-[1.6]">
                <dt className="shrink-0 text-fg-muted">{t("enroll.tutor")}</dt>
                <dd className="min-w-0 text-right font-semibold break-words text-fg">{classDetails.tutorName}</dd>
              </div>
              <div className="flex min-h-12 items-center justify-between gap-4 py-2.5 text-[15px] leading-[1.6]">
                <dt className="shrink-0 text-fg-muted">{t("enroll.schedule")}</dt>
                <dd className="min-w-0 text-right font-semibold break-words text-fg">{classDetails.schedule}</dd>
              </div>
              <div className="flex min-h-12 items-center justify-between gap-4 py-2.5 text-[15px] leading-[1.6]">
                <dt className="shrink-0 text-fg-muted">{t("enroll.tuition")}</dt>
                <dd>
                  <Chip tone="success" icon={CheckCircle2}>
                    {t("enroll.free")}
                  </Chip>
                </dd>
              </div>
            </dl>
          </div>
        </div>
        <BottomActionBar>
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-2.5">
            {nextAction ? (
              <Link
                href={nextAction.href}
                id="btn-start-first-lesson"
                className={cn(buttonVariants({ variant: "brand", size: "cta-lg" }), "w-full")}
              >
                {nextAction.isStorytime ? <BookOpen aria-hidden="true" /> : <DoorOpen aria-hidden="true" />}
                {nextAction.label}
              </Link>
            ) : null}
            <Link
              href="/dashboard"
              id="btn-go-dashboard"
              className={cn(
                buttonVariants({ variant: nextAction ? "outline" : "brand", size: nextAction ? "touch" : "cta-lg" }),
                "w-full",
              )}
            >
              <Home aria-hidden="true" />
              {nextAction ? "ไปเส้นทางการเรียนรู้" : t("payment.success.dashboardCta")}
            </Link>
          </div>
        </BottomActionBar>
      </Screen>
    );
  }

  /* ── Confirm step ── */
  const seats = getEnrollSeatState(classDetails.currentStudents, classDetails.maxStudents);
  const cta = getEnrollCtaKind(seats.isFull, classDetails.price);

  return (
    <Screen>
      <EnrollAppBar />
      <CheckoutStepper currentStep={1} className="mx-auto w-full max-w-2xl" />

      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 pt-3 pb-6">
        {/* Class hero in the level's tone (flat, rim, no ledge). */}
        <section
          aria-labelledby="enroll-class-title"
          className={cn(
            "relative overflow-hidden rounded-[var(--radius-card)] border-[1.5px] border-clay-rim p-5",
            levelToneClass[getLevelTone(classDetails.cefrLevel)].soft,
          )}
        >
          <Chip tone="paper" size="md" icon={CheckCircle2}>
            {t("enroll.confirmClass")}
          </Chip>
          <h2 id="enroll-class-title" className="t-title-l mt-3 text-balance text-fg">
            {noOrphan(classDetails.className)}
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {classDetails.cefrLevel ? (
              <Chip tone="paper" size="md" icon={BarChart2}>
                {`${t("enroll.cefrChipPrefix")} ${classDetails.cefrLevel}`}
              </Chip>
            ) : null}
            <Chip tone="paper" size="md" icon={Users} className="[&>span]:font-sans [&>span]:tabular-nums">
              {`${classDetails.currentStudents}/${classDetails.maxStudents}`}
            </Chip>
          </div>
        </section>

        {seats.isFull ? (
          <Notice
            tone="warning"
            role="status"
            title={t("enroll.fallbackBannerTitle")}
            description={t("enroll.fallbackBannerDesc")}
            action={<BrowseClassesLink variant="brandSoft" label={t("enroll.browseClasses")} />}
          />
        ) : null}

        <ListGroup aria-label={t("enroll.confirmClass")}>
          <InfoRow
            leading={<UserAvatar src={classDetails.tutorPictureUrl} name={classDetails.tutorName} decorative />}
            label={t("enroll.tutor")}
            value={classDetails.tutorName}
          />
          <InfoRow leading={<IconTile icon={BookOpen} size="sm" />} label={t("enroll.book")} value={classDetails.bookTitle} />
          <InfoRow
            leading={<IconTile icon={BarChart2} size="sm" tone={getLevelTone(classDetails.cefrLevel)} />}
            label={t("enroll.level")}
            value={classDetails.cefrLevel}
          />
          <InfoRow
            leading={<IconTile icon={CalendarDays} size="sm" tone="purple" />}
            label={t("enroll.schedule")}
            value={classDetails.schedule}
          />
        </ListGroup>

        <Surface padding="none" className="p-[18px]">
          <div className="flex items-baseline justify-between gap-3">
            <span className="t-body-s text-fg-muted">{t("enroll.students")}</span>
            <span className="text-base leading-[1.5] font-semibold text-fg tabular-nums">
              {classDetails.currentStudents}/{classDetails.maxStudents}{" "}
              <span className="text-sm font-normal text-fg-muted">{t("enroll.peopleUnit")}</span>
            </span>
          </div>
          <ProgressBar
            value={seats.spotsPercent}
            tone={seats.busy ? "warning" : "brand"}
            label={t("enroll.students")}
            className="mt-2.5"
          />
          {seats.urgent ? (
            <p className="mt-2.5 flex items-center gap-1.5 text-sm leading-[1.6] font-semibold text-warning-fg">
              <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
              {t("enroll.urgentSeatsPrefix")} {seats.spotsLeft} {t("enroll.urgentSeatsSuffix")}
            </p>
          ) : null}
        </Surface>

        <ListGroup header={t("enroll.studentInfo")}>
          <InfoRow
            leading={<UserAvatar src={profile.pictureUrl} name={profile.displayName} decorative />}
            label={t("enroll.name")}
            value={profile.displayName}
          />
        </ListGroup>

        {classDetails.totalHours ? (
          <p className="px-1 text-[13px] leading-[1.6] text-fg-muted">
            {t("enroll.hoursPrefix")} {classDetails.totalHours} {t("enroll.hoursSuffix")}
          </p>
        ) : null}

        {classDetails.price > 0 && !seats.isFull ? (
          <p className="flex items-start gap-2 rounded-[var(--radius-field)] bg-surface-muted px-3.5 py-2.5 text-[13px] leading-[1.6] text-fg-muted">
            <TicketPercent aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-icon-brand" strokeWidth={2.2} />
            <span>มีโค้ดส่วนลด? กรอกและดูยอดสุทธิได้ทันทีในหน้าชำระเงิน</span>
          </p>
        ) : null}
      </div>

      <BottomActionBar>
        <div className="mx-auto flex w-full max-w-2xl items-center gap-3">
          <div className="min-w-0 shrink-0">
            <p className="text-xs leading-[1.6] font-medium text-fg-muted">{t("enroll.tuition")}</p>
            <p className="text-[22px] leading-[1.3] font-semibold text-fg tabular-nums max-[374px]:text-xl">
              {classDetails.price === 0 ? t("enroll.free") : formatTHB(classDetails.price)}
              {classDetails.price === 0 ? null : (
                <span className="ml-1 text-xs font-normal text-fg-muted max-[374px]:ml-0 max-[374px]:block">
                  {t("enroll.perCourse")}
                </span>
              )}
            </p>
          </div>
          <Button
            variant="brand"
            size="cta-lg"
            className={cn(
              "min-w-0 flex-1 max-[374px]:px-3.5 max-[374px]:text-[15px]",
              seats.isFull && "bg-fill-muted text-fg-muted shadow-none",
            )}
            onClick={handleAction}
            disabled={seats.isFull}
            loading={enrolling}
          >
            {enrolling
              ? t("enroll.processing")
              : cta === "full"
                ? t("enroll.ctaFull")
                : cta === "free"
                  ? t("enroll.ctaFree")
                  : "ไปขั้นตอนชำระเงิน"}
            {enrolling || cta === "full" ? null : <ArrowRight aria-hidden="true" />}
          </Button>
        </div>
      </BottomActionBar>
    </Screen>
  );
}

export default function EnrollPage() {
  return (
    <Suspense fallback={<EnrollSkeleton label={t("enroll.loadingPreparing")} />}>
      <EnrollContent />
    </Suspense>
  );
}
