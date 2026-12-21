"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { BookOpen, CheckCircle2, Clock, CreditCard, DoorOpen, Home, RotateCw, ShieldCheck, Sparkles, XCircle } from "lucide-react";
import { ReedyMascot } from "@tutor-advantage/ui";
import {
  AppBar,
  BottomActionBar,
  Chip,
  LoadingAnnouncement,
  Screen,
  Spinner,
  StatusScreen,
} from "@/components/mobile";
import { Confetti } from "@/components/celebrate/Confetti";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatSatang, noOrphan } from "@/lib/format";
import { t } from "@/lib/i18n";
import { getChargeFailureKey, getPaymentMethodLabelKey } from "@/lib/paymentFlow";
import { cn } from "@/lib/utils";
import { buildEnrollmentSuccessAction } from "./checkoutHelpers";
import { CheckoutStepper } from "./CheckoutStepper";
import { ThaiText } from "./ThaiText";

/* ─── Card result (3DS return: pending / failed) ─────────────────────────── */

export interface CardResultStepProps {
  status: "pending" | "failed";
  /** Omise failure message (English): only used to pick friendly copy. */
  failureMessage: string | null;
  loading: boolean;
  onCheckAgain: () => void;
  onRetryCard: () => void;
  onChangeMethod: () => void;
}

/**
 * After the bank's 3DS page: still pending (check again) or failed (pay
 * again). Reedy calm while waiting, oops on a failure: the cause, then the recovery.
 */
export function CardResultStep({
  status,
  failureMessage,
  loading,
  onCheckAgain,
  onRetryCard,
  onChangeMethod,
}: CardResultStepProps) {
  const failed = status === "failed";
  return (
    <Screen>
      <AppBar title={t("payment.result.title")} onBack={onChangeMethod} />
      <CheckoutStepper
        currentStep={2}
        subStepLabel="ตรวจสอบผลการชำระผ่านบัตร"
        className="mx-auto w-full max-w-2xl"
      />
      <div role="status" aria-live="polite" className="flex flex-1 flex-col">
        <StatusScreen
          icon={failed ? XCircle : Clock}
          tone={failed ? "red" : "amber"}
          mascot={failed ? "oops" : "calm"}
          title={failed ? t("payment.result.failedTitle") : t("payment.result.pendingTitle")}
          description={
            <ThaiText
              text={failed ? t(getChargeFailureKey(failureMessage, "card")) : t("payment.result.pendingDescription")}
            />
          }
        />
      </div>
      <BottomActionBar>
        <div className="mx-auto flex w-full max-w-2xl min-w-0 flex-1 flex-col gap-2.5">
          {failed ? (
            <Button variant="brand" size="cta-lg" className="w-full" onClick={onRetryCard}>
              <CreditCard aria-hidden="true" />
              {t("payment.result.tryAgain")}
            </Button>
          ) : (
            <Button variant="brand" size="cta-lg" className="w-full" loading={loading} onClick={onCheckAgain}>
              {loading ? null : <RotateCw aria-hidden="true" />}
              {loading ? t("payment.result.checking") : t("payment.result.checkAgain")}
            </Button>
          )}
          <Button variant="outline" size="touch" className="w-full" disabled={loading} onClick={onChangeMethod}>
            {t("payment.result.changeMethod")}
          </Button>
        </div>
      </BottomActionBar>
    </Screen>
  );
}

/* ─── Success ────────────────────────────────────────────────────────────── */

export interface SuccessStepProps {
  classTitle: string;
  tutor: string;
  amountSatang: number | null;
  /** The intent's method ("promptpay", "card", "DISCOUNT_CODE"). */
  method: string;
  /** The class the enrollment is in (null = unknown: home only). */
  classId: string | null;
  /** Optional book cycle ID for routing Storytime classes back to the exact week view. */
  cycleId?: string | null;
  /** Optional book title/code label used to detect Storytime enrollment routing. */
  bookLabel?: string | null;
}

function ReceiptRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 py-2.5 text-[15px] leading-[1.6]">
      <dt className="shrink-0 text-fg-muted">{label}</dt>
      <dd className="min-w-0 text-right font-semibold break-words text-fg">{children}</dd>
    </div>
  );
}

/**
 * Receipt + joyful celebration after a successful payment (or active/฿0
 * enrollment). Reedy cheer + canvas confetti (honors prefers-reduced-motion)
 * + at most ONE sunshine reward pill on the view.
 */
export function SuccessStep({
  classTitle,
  tutor,
  amountSatang,
  method,
  classId,
  cycleId = null,
  bookLabel = null,
}: SuccessStepProps) {
  const nextAction = buildEnrollmentSuccessAction({ classId, cycleId, bookLabel, classTitle });

  return (
    <Screen>
      <Confetti intensity="big" origin={{ x: 0.5, y: 0.25 }} />
      <AppBar title={t("payment.select.title")} />
      <CheckoutStepper currentStep={2} completed className="mx-auto w-full max-w-2xl" />
      <div
        role="status"
        aria-live="polite"
        className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center px-4 pt-6 pb-6 text-center"
      >
        <ReedyMascot mood="cheer" size="lg" decorative />
        <h2 className="mt-4 font-heading text-2xl leading-[1.3] font-bold text-balance text-fg">
          ยินดีต้อนรับสู่ {noOrphan(classTitle)}
        </h2>
        <p className="mt-1.5 max-w-[320px] text-[15px] leading-[1.6] text-balance text-fg-muted">
          {t("payment.success.description")} พร้อมเริ่มบทเรียนแรกได้เลยนะ
        </p>
        <span
          data-reward-group="sunshine"
          className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full bg-accent-solid px-4 text-sm leading-none font-semibold text-on-accent shadow-[inset_0_0_0_1.5px_var(--accent-edge)]"
        >
          <Sparkles aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.4} />
          ปลดล็อกบทเรียนแล้ว
        </span>

        <div className="mt-5 w-full rounded-[var(--radius-card)] border-[1.5px] border-clay-rim bg-surface text-left shadow-[var(--shadow-card)]">
          {amountSatang !== null ? (
            <div className="flex flex-col items-center gap-0.5 border-b-[1.5px] border-hairline px-5 pt-4 pb-3.5 text-center">
              <span className="text-sm leading-[1.6] text-fg-muted">{t("payment.success.amountLabel")}</span>
              <span className="text-[28px] leading-[1.25] font-semibold text-fg tabular-nums">{formatSatang(amountSatang)}</span>
            </div>
          ) : null}
          <dl className="divide-y-[1.5px] divide-hairline px-5 py-1">
            <ReceiptRow label={t("payment.success.classLabel")}>{classTitle}</ReceiptRow>
            <ReceiptRow label={t("payment.success.tutorLabel")}>{tutor}</ReceiptRow>
            <ReceiptRow label={t("payment.success.methodLabel")}>{t(getPaymentMethodLabelKey(method))}</ReceiptRow>
            <ReceiptRow label={t("payment.success.statusLabel")}>
              <Chip tone="success" icon={CheckCircle2}>
                {t("payment.success.confirmedStatus")}
              </Chip>
            </ReceiptRow>
          </dl>
        </div>
        <p className="mt-4 text-sm leading-[1.6] text-fg-muted">{t("payment.success.lineNotice")}</p>
      </div>
      <BottomActionBar>
        {nextAction ? (
          <div className="mx-auto flex w-full max-w-2xl min-w-0 flex-1 flex-col gap-2.5">
            <Link
              href={nextAction.href}
              id="btn-enter-lesson"
              className={cn(buttonVariants({ variant: "brand", size: "cta-lg" }), "w-full")}
            >
              {nextAction.isStorytime ? <BookOpen aria-hidden="true" /> : <DoorOpen aria-hidden="true" />}
              {nextAction.label}
            </Link>
            <Link
              href="/dashboard"
              id="btn-go-dashboard"
              className={cn(buttonVariants({ variant: "outline", size: "touch" }), "w-full")}
            >
              <Home aria-hidden="true" />
              ไปเส้นทางการเรียนรู้
            </Link>
          </div>
        ) : (
          <div className="mx-auto flex w-full max-w-2xl">
            <Link
              href="/dashboard"
              id="btn-go-dashboard"
              className={cn(buttonVariants({ variant: "brand", size: "cta-lg" }), "flex-1")}
            >
              <Home aria-hidden="true" />
              {t("payment.success.dashboardCta")}
            </Link>
          </div>
        )}
      </BottomActionBar>
    </Screen>
  );
}

/* ─── Interim screens ────────────────────────────────────────────────────── */

/** Shown while the webview leaves for the bank's 3DS page (the pay button cannot be tapped again). */
export function RedirectingScreen({ authorizeUri }: { authorizeUri: string }) {
  return (
    <Screen>
      <StatusScreen
        icon={ShieldCheck}
        tone="brand"
        mascot="calm"
        // No app bar on this screen: the title is its h1.
        as="h1"
        title={t("payment.redirect.title")}
        description={t("payment.redirect.description")}
        primaryAction={
          <div className="flex flex-col items-center gap-4">
            <Spinner size="lg" className="text-icon-brand" label={t("payment.redirect.title")} />
            <a href={authorizeUri} className={buttonVariants({ variant: "ghost", size: "touch" })}>
              {t("payment.redirect.fallback")}
            </a>
          </div>
        }
      />
    </Screen>
  );
}

/** Shown while a returned intent (3DS return) is checked, instead of flashing the method screen. */
export function ResumingScreen() {
  return (
    <Screen>
      <AppBar title={t("payment.select.title")} />
      <LoadingAnnouncement label={t("payment.resume.title")} />
      <StatusScreen
        icon={ShieldCheck}
        tone="brand"
        mascot="calm"
        title={t("payment.resume.title")}
        description={t("payment.resume.description")}
      >
        <Spinner size="lg" className="mx-auto text-icon-brand" />
      </StatusScreen>
    </Screen>
  );
}
