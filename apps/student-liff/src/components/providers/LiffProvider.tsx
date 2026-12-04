"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import liff from "@line/liff";
import type { Liff } from "@line/liff";
import { usePathname, useRouter } from "next/navigation";
import { buildLoginForCurrentPage } from "../../app/(auth)/login/_components/loginRedirect";
import { submitTutorLogout } from "@tutor-advantage/shared-config/dist/tutorLogoutForm";
import { isPublicInformationPath } from "../../lib/publicCourses";
// Relative (like AssessmentPanel) so vitest, whose "@" alias points at another app, can load this file.
import { clearResourceCache } from "../../lib/cachedResource";
import { markSessionReady, resetSessionProbe } from "../../lib/cookieUtils";
import { clientDiagnostic } from "../../lib/clientDiagnostic";

/**
 * Coarse category of a start-up failure, so screens can show friendly Thai
 * copy and the right action instead of the raw technical `error` message:
 * - "config": the app is misconfigured (missing/invalid LIFF id) — contact support
 * - "network": LINE or our servers could not be reached — check internet, retry
 * - "auth": LINE login or the session exchange was rejected — log in again
 * - "unknown": anything else — retry
 */
export type LiffErrorCode = "config" | "network" | "auth" | "unknown";

export interface LiffProfile {
  displayName: string;
  userId: string;
  pictureUrl?: string;
  statusMessage?: string;
}

export interface LiffContextType {
  liff: Liff | null;
  /** Start-up finished (successfully or not). Pages gate their first API call on this. */
  isReady: boolean;
  /** Technical error message (for logs/debug, not for kids). */
  error: string | null;
  /** Error category for user-facing copy; null while there is no error. */
  errorCode: LiffErrorCode | null;
  profile: LiffProfile | null;
  signupConsentRequired?: boolean;
  /** Full logout (session probe, data cache, cookie, LINE login) and a hard navigation to /login. */
  logout: () => void;
  /** Re-run start-up after a failure. Reloads the page: liff.init() may only run once per page. */
  retry: () => void;
}

const LiffContext = createContext<LiffContextType>({
  liff: null,
  isReady: false,
  error: null,
  errorCode: null,
  profile: null,
  signupConsentRequired: false,
  logout: () => {},
  retry: () => {},
});

export const useLiff = () => useContext(LiffContext);

const ID_TOKEN_REFRESH_BUFFER_MS = 60_000;

function getIdTokenExpiresAt(idToken: string): number | null {
  const [, payload] = idToken.split(".");
  if (!payload) return null;

  try {
    const normalizedPayload = payload.replace(/-/g, "+").replace(/_/g, "/");
    const paddedPayload = normalizedPayload.padEnd(
      normalizedPayload.length + ((4 - (normalizedPayload.length % 4)) % 4),
      "=",
    );
    const decoded = JSON.parse(window.atob(paddedPayload)) as { exp?: number };
    return typeof decoded.exp === "number" ? decoded.exp * 1000 : null;
  } catch {
    return null;
  }
}

async function clearStudentSessionCookie() {
  try {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    return response.ok && !(await response.json()).storytimeSignoutUnconfirmed;
  } catch { return false; }
}

// ── Telemetry ──────────────────────────────────────────────────────────────

const TELEMETRY_ENDPOINT = "/api/debug/client-error";

/** Happy-path breadcrumbs. Sent only while debugging; every other stage is a failure and always sent. */
const BREADCRUMB_STAGES = new Set([
  "liff_init_start",
  "liff_init_success",
  "auth_exchange_start",
  "auth_exchange_success",
]);

/** Operators can enable diagnostic events. Only development builds accept a debug query. */
function isLiffDebugEnabled(): boolean {
  if (process.env.NEXT_PUBLIC_LIFF_DEBUG === "1") return true;
  if (process.env.NODE_ENV !== "development") return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return params.has("li.origin") || params.has("li.debug");
  } catch {
    return false;
  }
}

/** sendBeacon survives the liff.login() redirect; fetch keepalive is the fallback. */
function sendTelemetry(payload: Record<string, unknown>) {
  let body: string;
  try {
    body = JSON.stringify(payload);
  } catch {
    return;
  }
  try {
    if (
      typeof navigator.sendBeacon === "function" &&
      navigator.sendBeacon(TELEMETRY_ENDPOINT, new Blob([body], { type: "application/json" }))
    ) {
      return;
    }
  } catch {
    // Fall through to fetch.
  }
  fetch(TELEMETRY_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => {});
}

// ── Error classification ───────────────────────────────────────────────────

const NETWORK_MESSAGE = /failed to fetch|fail to fetch|networkerror|network request failed|load failed|timed? ?out/i;

function classifyInitError(err: unknown, message: string): LiffErrorCode {
  if (NETWORK_MESSAGE.test(message)) return "network";
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code: unknown }).code)
      : "";
  switch (code) {
    case "INVALID_CONFIG":
    case "INVALID_ARGUMENT":
      return "config";
    case "UNAUTHORIZED":
    case "FORBIDDEN":
    case "INVALID_ID_TOKEN":
      return "auth";
    case "TIMEOUT":
    case "RATE_LIMIT_EXCEEDED":
      return "network";
    default:
      return "unknown";
  }
}

type ExchangeOutcome =
  | { kind: "ok"; profile?: LiffProfile; resumed: boolean }
  | { kind: "closeReader" }
  | { kind: "relogin" }
  | { kind: "consentRequired" }
  | { kind: "error"; message: string; code: LiffErrorCode };

type Reporter = (stage: string, err: unknown, extra?: Record<string, unknown>) => void;

/** POST the LINE ID token to /api/auth/line, which sets the HttpOnly student-session cookie. */
async function exchangeIdToken(idToken: string, report: Reporter): Promise<ExchangeOutcome> {
  try {
    report("auth_exchange_start", "starting");
    const authRes = await fetch("/api/auth/line", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
    });
    if (!authRes.ok) {
      const errorPayload = await authRes.json().catch(() => ({}));
      if (authRes.status === 428 && errorPayload?.code === "TERMS_ACCEPTANCE_REQUIRED") {
        return { kind: "consentRequired" };
      }
      const message =
        (errorPayload as { error?: string }).error ||
        "Backend login failed";
      report("auth_exchange_failed", message, { status: authRes.status });
      if ((errorPayload as { code?: string }).code === "STORYTIME_SIGNOUT_REQUIRED") return { kind: "closeReader" };
      if ((errorPayload as { code?: string }).code === "LINE_ID_TOKEN_EXPIRED") {
        return { kind: "relogin" };
      }
      const status = authRes.status;
      return {
        kind: "error",
        message,
        code: status >= 500 || status === 408 || status === 429 ? "network" : "auth",
      };
    }
    report("auth_exchange_success", "ok");
    const { profile, resumed } = await authRes.json() as { profile?: LiffProfile; resumed?: boolean };
    return { kind: "ok", profile, resumed: resumed === true };
  } catch (authErr) {
    report("auth_exchange_error", authErr);
    return {
      kind: "error",
      message: authErr instanceof Error ? authErr.message : "Backend login failed",
      code: "network",
    };
  }
}

export const LiffProvider = ({ children }: { children: React.ReactNode }) => {
  const pathname = usePathname();
  const router = useRouter();
  const publicInformation = isPublicInformationPath(pathname);
  const [signupConsentRequired, setSignupConsentRequired] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<LiffErrorCode | null>(null);
  const [profile, setProfile] = useState<LiffContextType["profile"]>(null);
  // liff.init() must run once per page. Strict Mode (dev) runs effects twice on
  // the same instance (refs survive), so the second run must not start a parallel init.
  const initStartedRef = useRef(false);

  const redirectingToConsent = signupConsentRequired && !publicInformation && pathname !== "/login";
  useEffect(() => {
    if (redirectingToConsent) {
      router.replace(buildLoginForCurrentPage(pathname, window.location.search));
    }
  }, [redirectingToConsent, pathname, router]);

  useEffect(() => {
    if (publicInformation) { setIsReady(true); return; }
    if (initStartedRef.current) return;
    setIsReady(false);
    initStartedRef.current = true;

    const debugTelemetry = isLiffDebugEnabled();
    const reportError: Reporter = (stage, err, extra) => {
      const isBreadcrumb = BREADCRUMB_STAGES.has(stage);
      if (isBreadcrumb && !debugTelemetry) return;
      const msg = err instanceof Error ? err.message : String(err);
      sendTelemetry(clientDiagnostic({
        stage,
        kind: isBreadcrumb ? undefined : classifyInitError(err, msg),
        url: window.location.pathname,
        isInLine: navigator.userAgent.toLowerCase().includes(" line/"),
        ...extra,
      }));
    };

    const fail = (message: string, code: LiffErrorCode) => {
      setError(message);
      setErrorCode(code);
    };

    const relogin = async () => {
      const cleared = await clearStudentSessionCookie();
      liff.logout();
      if (cleared) liff.login({ redirectUri: window.location.href });
      else submitTutorLogout(true);
    };

    const init = async () => {
      const liffId = process.env.NEXT_PUBLIC_LIFF_ID;

      if (!liffId) {
        const errorMsg = "LIFF_ID is missing in environment variables (.env.local)";
        console.error(errorMsg);
        fail(errorMsg, "config");
        setIsReady(true);
        return;
      }

      try {
        const isLocalhost = window.location.hostname === "localhost";
        const useMock = process.env.NODE_ENV === "development" && isLocalhost;

        // The NODE_ENV literal makes this branch dead code in production builds,
        // so the mock is never part of the production bundle.
        if (process.env.NODE_ENV === "development" && useMock) {
          const { LiffMockPlugin } = await import("@line/liff-mock");
          liff.use(new LiffMockPlugin());
        }

        // Keep the remote inspector out of the production client bundle.
        if (process.env.NODE_ENV === "development" && new URLSearchParams(window.location.search).get("li.origin")) {
          const { LIFFInspectorPlugin } = await import("@line/liff-inspector");
          liff.use(new LIFFInspectorPlugin());
        }

        reportError("liff_init_start", "starting", { useMock });

        // LIFF SDK fetches liffsdk.line-scdn.net/xlt/* for extensions and i18n
        // during init. This fails in LINE WebView on some devices. Proxy these
        // requests through our Next.js server to avoid the issue.
        const originalFetch = window.fetch;
        window.fetch = async (input: RequestInfo | URL, initOpts?: RequestInit) => {
          const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
          if (url.includes("liffsdk.line-scdn.net/xlt/")) {
            const proxyPath = url.split("liffsdk.line-scdn.net/xlt/")[1];
            const proxyUrl = `/api/liff-proxy/${proxyPath}`;
            return originalFetch(proxyUrl, initOpts);
          }
          return originalFetch(input, initOpts);
        };

        try {
          await liff.init({
            liffId,
            // @ts-expect-error: mock is a custom property from the @line/liff-mock plugin
            mock: useMock,
          });
        } finally {
          window.fetch = originalFetch;
        }

        reportError("liff_init_success", "ok", {
          isLoggedIn: liff.isLoggedIn(),
          isInClient: liff.isInClient(),
        });

        let devSessionProfileLoaded = false;
        if (useMock) {
          try {
            const devStateRes = await fetch("/api/dev/state", { cache: "no-store" });
            if (devStateRes.ok) {
              const devState = await devStateRes.json() as {
                user?: {
                  userId?: string;
                  displayName?: string;
                  profilePictureUrl?: string | null;
                };
              };
              const devUser = devState.user;
              if (devUser?.userId) {
                setProfile({
                  userId: devUser.userId,
                  displayName: devUser.displayName || "Dev Student",
                  pictureUrl: devUser.profilePictureUrl || undefined,
                });
                devSessionProfileLoaded = true;
              }
            }
          } catch (devAuthErr) {
            reportError("dev_auth_profile_error", devAuthErr);
          }
        }

        if (!devSessionProfileLoaded && liff.isLoggedIn()) {
          // Mock mode (localhost dev) has no real LINE token to exchange.
          const idToken = useMock ? null : liff.getIDToken();

          // An ID token about to expire would be rejected by the backend:
          // refresh it through a LINE re-login before doing any network work.
          if (idToken) {
            const expiresAt = getIdTokenExpiresAt(idToken);
            if (expiresAt && Date.now() + ID_TOKEN_REFRESH_BUFFER_MS >= expiresAt) {
              await relogin();
              return;
            }
          }

          // getProfile() (api.line.me) and the session exchange (our server)
          // are independent: run them in parallel instead of back to back.
          const profileRequest = liff.getProfile().then(
            (userProfile) => ({ ok: true as const, profile: userProfile }),
            (profileErr: unknown) => ({ ok: false as const, error: profileErr }),
          );
          const exchangeRequest: Promise<ExchangeOutcome | null> = useMock
            ? Promise.resolve(null)
            : idToken
              ? exchangeIdToken(idToken, reportError)
              : Promise.resolve(null);

          const [profileResult, exchange] = await Promise.all([profileRequest, exchangeRequest]);

          if (exchange?.kind === "ok" && exchange.profile) {
            // Only a freshly verified LINE account can contribute its avatar.
            // A resumed app session owns every profile field.
            setProfile(exchange.resumed || !profileResult.ok ? exchange.profile : {
              ...profileResult.profile,
              ...exchange.profile,
            });
          } else if (profileResult.ok && exchange?.kind !== "consentRequired") {
            setProfile(profileResult.profile);
          }

          if (!useMock) {
            if (!idToken) {
              reportError("no_id_token", "LINE did not return an ID token");
              fail("LINE did not return an ID token", "auth");
            } else if (exchange?.kind === "closeReader") {
              clearResourceCache(undefined, { revalidate: false });
              resetSessionProbe();
              setProfile(null);
              submitTutorLogout();
              return;
            } else if (exchange?.kind === "relogin") {
              await relogin();
              return;
            } else if (exchange?.kind === "consentRequired") {
              setProfile(null);
              setSignupConsentRequired(true);
              setIsReady(true);
              return;
            } else if (exchange?.kind === "error") {
              fail(exchange.message, exchange.code);
            } else if (exchange?.kind === "ok") {
              // The HttpOnly cookie is set: skip the /api/auth/session probe on
              // the next screens, and never show data cached for a previous session.
              markSessionReady();
              clearResourceCache();
            }
          }

          // A getProfile() failure is handled exactly like an init failure.
          if (!profileResult.ok && !(exchange?.kind === "ok" && exchange.profile)) throw profileResult.error;
        }

        setIsReady(true);
      } catch (err) {
        const errorObject = err instanceof Error ? err : new Error(String(err));
        const rawMsg = errorObject.message || "Failed to initialize LIFF";

        reportError("liff_init_error", err);

        // Help diagnose ngrok URL-mismatch: "Failed to fetch" during init means
        // LINE WebView can't validate the LIFF endpoint — update LINE Developers
        // Console to match the current URL.
        const isFetchError =
          rawMsg.toLowerCase().includes("failed to fetch") ||
          rawMsg.toLowerCase().includes("fail to fetch") ||
          rawMsg.toLowerCase().includes("networkerror");

        const displayMsg =
          isFetchError
            ? `LIFF network error — origin: ${window.location.origin}, UA: ${navigator.userAgent.slice(0, 80)}`
            : rawMsg;

        fail(displayMsg, isFetchError ? "network" : classifyInitError(err, rawMsg));
        setIsReady(true);
      }
    };

    init();
  }, [publicInformation]);

  /**
   * Log the student out: forget the confirmed session and every cached
   * response, clear the student-session cookie, end the LINE login when there
   * is one, and leave for /login (a full load, so no in-memory state survives).
   * Always completes, even when LIFF reports "not logged in" (expired LINE token
   * while the student-session cookie is still valid).
   */
  const logout = useCallback(() => {
    resetSessionProbe();
    clearResourceCache(undefined, { revalidate: false });
    setProfile(null);
    if (liff?.isLoggedIn()) {
      liff.logout();
    }
    submitTutorLogout();
  }, []);

  const retry = useCallback(() => {
    window.location.reload();
  }, []);

  const value = useMemo(
    () => ({ liff, isReady, error, errorCode, profile, signupConsentRequired, logout, retry }),
    [isReady, error, errorCode, profile, signupConsentRequired, logout, retry],
  );

  return (
    <LiffContext.Provider value={value}>
      {redirectingToConsent ? null : children}
    </LiffContext.Provider>
  );
};
