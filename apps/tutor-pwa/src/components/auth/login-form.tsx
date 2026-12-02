"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { thaiCopy } from "@/lib/thaiText";

/** Google "G" mark (brand colours are required by Google's sign-in guidelines). */
function GoogleMark() {
  return (
    <svg aria-hidden="true" className="size-5 shrink-0" viewBox="0 0 24 24">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}

const documentLinkClass = "inline-flex min-h-11 items-center rounded-sm text-sm font-semibold text-brand-fg underline decoration-brand-fg/40 underline-offset-4 hover:decoration-brand-fg";

export function LoginForm() {
  const [accepted, setAccepted] = useState(false);

  return (
    <form action="/api/auth/google" method="post" className="grid gap-4">
      <div className="rounded-xl border border-hairline bg-surface-muted px-3 pt-1 pb-0.5">
        <label className="flex min-h-11 cursor-pointer items-start gap-3 pt-2 type-body-s text-fg">
          <input
            type="checkbox"
            name="acceptTerms"
            value="yes"
            required
            checked={accepted}
            onChange={(event) => setAccepted(event.target.checked)}
            className="mt-0.5 size-5 shrink-0 accent-brand-solid"
          />
          <span>{thaiCopy(t("app.loginAgreementLabel"))}</span>
        </label>
        <div className="ml-8 flex flex-wrap gap-x-4">
          <Link href="/terms" className={documentLinkClass}>{t("app.termsOfService")}</Link>
          <Link href="/privacy" className={documentLinkClass}>{t("app.privacyPolicy")}</Link>
        </div>
      </div>
      <Button
        id="btn-google-login"
        variant="outline"
        size="xl"
        type="submit"
        disabled={!accepted}
        className="h-14 w-full gap-3 bg-surface text-base font-semibold"
      >
        <GoogleMark />
        {t("app.signInWithGoogle")}
      </Button>
    </form>
  );
}
