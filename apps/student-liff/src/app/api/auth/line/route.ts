import { NextRequest, NextResponse } from "next/server";
import { decodeJwt } from "jose/jwt/decode";
import { jwtVerify } from "jose/jwt/verify";
import { signedClientIpHeaders } from "../../../../lib/clientIp";
import { getJwtSecret } from "../../../../lib/security";
import { IDENTITY_URL, LEARNING_URL } from "../../../../lib/service-urls";
import {
  createLineSessionBinding,
  hasLineSessionBinding,
  hasSignupConsent,
  LINE_SESSION_BINDING_COOKIE,
  SIGNUP_CONSENT_COOKIE,
  signupConsentCookieOptions,
} from "../../../../lib/signupConsent";
import { isTutorWebSession } from "@tutor-advantage/shared-config/dist/securityConfig";
import { revokeStorytimeSession, storytimeMarker } from "@tutor-advantage/shared-config/dist/storytimeSignout";

const SESSION_MAX_AGE = 7 * 24 * 60 * 60;
const sessionCookieOptions = {
  ...signupConsentCookieOptions,
  path: "/",
  maxAge: SESSION_MAX_AGE,
};
const bindingCookieOptions = {
  ...signupConsentCookieOptions,
  maxAge: SESSION_MAX_AGE,
};

function lineSubjectFrom(idToken: string) {
  try {
    const { sub } = decodeJwt(idToken);
    return typeof sub === "string" && sub ? sub : null;
  } catch {
    return null;
  }
}

async function resumeStudentSession(req: NextRequest, lineSubject: string) {
  const token = req.cookies.get("student-session")?.value;
  const binding = req.cookies.get(LINE_SESSION_BINDING_COOKIE)?.value;
  if (!token || !hasLineSessionBinding(binding, token, lineSubject)) return null;

  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(getJwtSecret()), {
      algorithms: ["HS256"],
    });
    if (typeof payload.userId !== "string" || !payload.userId || payload.tokenType !== undefined) return null;
  } catch {
    return null;
  }

  try {
    const response = await fetch(`${IDENTITY_URL}/v1/users/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (response.status === 401) return null;
    if (response.status === 403) {
      return NextResponse.json({ error: "App session rejected" }, { status: 403 });
    }
    if (response.ok) {
      const { user } = await response.json();
      if (typeof user?.userId === "string" && user.userId) {
        // The app cookie and profile must represent the same account, even
        // when a different account is currently signed into the LINE client.
        return NextResponse.json({
          success: true,
          resumed: true,
          profile: {
            userId: user.userId,
            displayName: user.displayName || "",
            pictureUrl: user.profilePictureUrl || undefined,
          },
        });
      }
    }
  } catch {
    // A failed profile lookup must not fall through to account creation.
  }
  return NextResponse.json({ error: "App session verification unavailable" }, { status: 502 });
}

export async function POST(req: NextRequest) {
  const { idToken } = (await req.json().catch(() => null)) ?? {};
  if (!idToken || typeof idToken !== "string") {
    return NextResponse.json({ error: "Missing idToken" }, { status: 400 });
  }

  const lineSubject = lineSubjectFrom(idToken);
  if (!lineSubject) {
    return NextResponse.json({ error: "Invalid LINE idToken" }, { status: 400 });
  }

  if (!hasSignupConsent(req.cookies.get(SIGNUP_CONSENT_COOKIE)?.value)) {
    // An active application session can continue without exchanging the LINE
    // token again. Only explicit acceptance can reach the account-creation API.
    const session = await resumeStudentSession(req, lineSubject);
    if (session) return session;

    const response = NextResponse.json({ code: "TERMS_ACCEPTANCE_REQUIRED" }, { status: 428 });
    if (req.cookies.has("student-session")) {
      response.cookies.set("student-session", "", { ...sessionCookieOptions, maxAge: 0 });
    }
    if (req.cookies.has(LINE_SESSION_BINDING_COOKIE)) {
      response.cookies.set(LINE_SESSION_BINDING_COOKIE, "", { ...bindingCookieOptions, maxAge: 0 });
    }
    return response;
  }

  let response: Response;
  try {
    response = await fetch(`${IDENTITY_URL}/v1/auth/callback`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...signedClientIpHeaders(req.headers) },
      body: JSON.stringify({ provider: "line", code: idToken }),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to reach identity service";
    console.error("[student-liff] /api/auth/line failed:", message);
    return NextResponse.json(
      {
        error: "Cannot reach identity service",
        details: message,
        identityUrl: IDENTITY_URL,
      },
      { status: 502 }
    );
  }

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    const errorPayload = err as {
      error?: string | { message?: string; details?: string };
      message?: string;
    };
    const nestedError =
      typeof errorPayload.error === "object" ? errorPayload.error : null;
    const message =
      nestedError?.details ||
      nestedError?.message ||
      (typeof errorPayload.error === "string" ? errorPayload.error : null) ||
      errorPayload.message ||
      "Auth failed";
    const code = /idtoken expired/i.test(message)
      ? "LINE_ID_TOKEN_EXPIRED"
      : undefined;

    return NextResponse.json(
      { error: message, ...(code ? { code } : {}) },
      { status: response.status }
    );
  }

  const data = await response.json();
  let { sessionToken } = data;
  const { user } = data;
  let maxAge = SESSION_MAX_AGE;
  if (typeof sessionToken !== "string" || !sessionToken || typeof user?.id !== "string" || !user.id) {
    return NextResponse.json({ error: "No session token returned" }, { status: 500 });
  }

  try {
    const consent = await fetch(`${IDENTITY_URL}/v1/users/me/consents`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sessionToken}`,
      },
      body: JSON.stringify({ consentType: "TERMS_AND_PRIVACY" }),
    });
    if (!consent.ok) {
      return NextResponse.json({ error: "Failed to record terms acceptance" }, { status: 502 });
    }
  } catch {
    return NextResponse.json({ error: "Failed to record terms acceptance" }, { status: 502 });
  }

  const previous = req.cookies.get("student-session")?.value;
  if (previous && previous !== sessionToken && req.cookies.has(storytimeMarker("student"))) {
    // Keep the original, signed source session when the same student returns from Storytime.
    const claims = await jwtVerify(previous, new TextEncoder().encode(getJwtSecret()), { algorithms: ["HS256"] })
      .then(result => result.payload).catch(() => null);
    const remaining = typeof claims?.exp === "number" ? claims.exp - Math.floor(Date.now() / 1000) : 0;
    if (claims?.role === "STUDENT" && isTutorWebSession(claims) && user.role === "STUDENT" &&
        claims.userId === user.id && remaining > 5 * 60) {
      sessionToken = previous;
      maxAge = Math.min(SESSION_MAX_AGE, remaining);
    } else if (!await revokeStorytimeSession(previous, LEARNING_URL)) {
      return NextResponse.json({ code: "STORYTIME_SIGNOUT_REQUIRED", error: "กรุณาออกจากบัญชีเดิมก่อนเข้าสู่ระบบอีกครั้ง" }, { status: 409 });
    }
  }

  const res = NextResponse.json({
    success: true,
    user,
    profile: { userId: user.id, displayName: user.name || "" },
  });
  res.cookies.set("student-session", sessionToken, { ...sessionCookieOptions, maxAge });
  res.cookies.set(
    LINE_SESSION_BINDING_COOKIE,
    createLineSessionBinding(sessionToken, lineSubject),
    bindingCookieOptions,
  );
  res.cookies.set(SIGNUP_CONSENT_COOKIE, "", { ...signupConsentCookieOptions, maxAge: 0 });
  return res;
}
