"use client";

import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck, Users } from "lucide-react";
import { Notice, Screen } from "@/components/mobile";
import { useLiff } from "@/components/providers/LiffProvider";
import { BrandMark } from "@/components/icons/BrandMark";
import { ReedyMini } from "@/components/mascot/ReedyMini";
import { LineIcon } from "@/components/icons/LineIcon";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { thaiCopy } from "@/lib/thaiText";
import { cn } from "@/lib/utils";
import { waitForSession } from "@/lib/cookieUtils";
import { BrandSplash, ENTRY_HERO_BG } from "../../_components/BrandSplash";
import { LiffErrorScreen } from "../../_components/LiffErrorScreen";
import { SESSION_ERROR_DETAIL, getLiffErrorKind, safeIsLoggedIn } from "../../_components/liffErrors";
import { useLiffRecovery } from "../../_components/useLiffRecovery";
import { getSafeRedirect } from "./_components/loginRedirect";

const emptySubscribe = () => () => {};
const getClientSearch = () => window.location.search;
const getServerSearch = () => "";

/** Keep Thai policy titles intact when the sentence wraps on narrow phones. */
const legalLinkClass =
  "inline-flex min-h-11 items-center rounded-sm px-1 font-semibold whitespace-nowrap text-brand-fg underline decoration-brand-fg/40 underline-offset-4";

export default function LoginPage() {
  const { liff, isReady, error, errorCode, signupConsentRequired, retry } = useLiff();
  const router = useRouter();
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [acceptanceError, setAcceptanceError] = useState(false);

  // Only same-origin paths (no open redirect); defaults to /dashboard.
  const search = useSyncExternalStore(emptySubscribe, getClientSearch, getServerSearch);
  const redirectPath = getSafeRedirect(search);
  const recover = useLiffRecovery(redirectPath);
  const isLoggedIn = isReady && safeIsLoggedIn(liff);

  // Logged in to LINE: wait until the student-session cookie is confirmed, then go on.
  useEffect(() => {
    if (isReady && !error && !signupConsentRequired && safeIsLoggedIn(liff)) {
      let cancelled = false;
      void waitForSession(20, 250).then((hasSession) => {
        if (cancelled) return;
        if (hasSession) router.replace(redirectPath);
        else setSessionError(SESSION_ERROR_DETAIL);
      });

      return () => {
        cancelled = true;
      };
    }
  }, [isReady, liff, error, signupConsentRequired, router, redirectPath]);

  if (error || sessionError) {
    const kind = getLiffErrorKind(errorCode, sessionError);
    return (
      <LiffErrorScreen
        kind={kind}
        details={error ?? sessionError}
        retrying={retrying}
        onRetry={() => {
          setRetrying(true);
          recover(kind);
        }}
      />
    );
  }

  // Starting up, or logged in and waiting for the session → splash (never an endless spinner:
  // waitForSession gives up after ~5s and the error screen above takes over).
  if (!isReady || (isLoggedIn && !signupConsentRequired)) {
    return <BrandSplash label={t("app.preparingLogin")} />;
  }

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!liff || !acceptedTerms || submitting) return;

    setSubmitting(true);
    setAcceptanceError(false);
    try {
      const response = await fetch("/api/auth/signup-consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accepted: true }),
      });
      if (!response.ok) throw new Error("Could not save terms acceptance");

      if (safeIsLoggedIn(liff)) {
        // The WebView is already signed into LINE. Repeat the application
        // session exchange now that it has explicit acceptance.
        retry();
      } else {
        liff.login({ redirectUri: window.location.origin + redirectPath });
      }
    } catch {
      setAcceptanceError(true);
      setSubmitting(false);
    }
  };

  return (
    <Screen>
      {/* Brand hero: flat hero colour + blobs, Reedy tucked behind the login card (never over the LINE button). */}
      <header className={cn(ENTRY_HERO_BG, "px-4 pt-[calc(var(--safe-top)+18px)] text-hero-fg")}>
        <div className="mx-auto flex w-full max-w-md items-end justify-between gap-2">
          <div className="min-w-0 flex-1 pb-12">
            <BrandMark size="md" />
            <p className="t-display mt-3 text-balance">{t("entry.brandName")}</p>
            <p className="text-[15px] leading-[1.6] font-medium text-hero-fg-muted">{t("app.studentPortal")}</p>
          </div>
          <ReedyMini mood="happy" size="lg" narrowSize="md" decorative className="-mr-1" />
        </div>
      </header>

      {/* Login card */}
      <div className="relative z-[3] -mt-[30px] px-4 pb-[calc(24px+var(--safe-bottom))]">
        <section
          aria-labelledby="login-title"
          className="mx-auto w-full max-w-md rounded-[var(--radius-card)] border-[1.5px] border-clay-rim bg-surface p-5 shadow-[var(--shadow-card)] max-[374px]:px-4"
        >
          <h1 id="login-title" className="t-title-l text-fg">
            สมัครหรือเข้าสู่ระบบ
          </h1>
          <p className="t-body-s mt-1 text-fg-muted">{t("app.loginSubtitle")}</p>

          <form className="mt-5" onSubmit={handleLogin}>
            <div id="student-signup-policies" className="t-body-s text-fg-muted">
              <p className="font-medium text-fg">ก่อนเริ่มต้น โปรดอ่านเอกสารสำคัญ</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2">
                <Link href="/terms" className={legalLinkClass}>{t("app.terms")}</Link>
                <span aria-hidden="true" className="text-fg-subtle">{t("app.and")}</span>
                <Link href="/privacy" className={legalLinkClass}>{t("app.privacyPolicy")}</Link>
              </div>
            </div>
            <label className="mt-1.5 flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-field)] border-[1.5px] border-clay-rim bg-surface-muted px-3.5 py-3">
              <input
                type="checkbox"
                required
                checked={acceptedTerms}
                onChange={(event) => setAcceptedTerms(event.target.checked)}
                aria-describedby="student-signup-policies"
                className="mt-0.5 size-5 shrink-0 cursor-pointer accent-brand-solid"
              />
              <span className="t-body-s font-semibold text-fg">
                ฉันอ่านและยอมรับข้อตกลง
                <span className="whitespace-nowrap">และนโยบายข้างต้น</span>
              </span>
            </label>
            <p className="mt-2.5 flex items-start gap-1.5 text-xs leading-[1.6] text-fg-muted">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-icon-brand" strokeWidth={2.2} />
              <span>ข้อมูลของคุณได้รับการคุ้มครองตามกฎหมาย PDPA และใช้เพื่อการเรียนเท่านั้น</span>
            </p>
            {acceptanceError ? (
              <p role="alert" className="t-body-s mt-2 text-danger-fg">
                ดำเนินการเข้าสู่ระบบไม่สำเร็จ กรุณาลองอีกครั้ง
              </p>
            ) : null}
            <Button
              id="btn-line-login"
              type="submit"
              variant="line"
              size="cta"
              className={cn("mt-4 w-full", signupConsentRequired && "px-6")}
              loading={submitting}
              disabled={!acceptedTerms || submitting}
            >
              {signupConsentRequired ? null : <LineIcon variant="mono" size={34} />}
              {signupConsentRequired ? "ยอมรับและดำเนินการต่อ" : t("app.lineLogin")}
            </Button>
          </form>

          <Notice
            tone="warning"
            icon={Users}
            title={t("app.underagePrefix")}
            description={t("app.underageNotice")}
            className="mt-5"
          />
        </section>

        <p className="mt-6 text-center text-xs leading-[1.6] text-fg-muted">
          {t("entry.copyright")}
          <br />
          {thaiCopy(t("app.securePaymentLine"))}
        </p>
      </div>
    </Screen>
  );
}
