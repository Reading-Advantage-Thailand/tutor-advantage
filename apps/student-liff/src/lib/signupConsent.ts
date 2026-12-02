import { createHmac, timingSafeEqual } from "node:crypto";
import { getJwtSecret } from "./security";

export const SIGNUP_CONSENT_COOKIE = "student-signup-terms";
export const LINE_SESSION_BINDING_COOKIE = "student-line-binding";
const CONSENT_MAX_AGE = 15 * 60;

export const signupConsentCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/api/auth/line",
  maxAge: CONSENT_MAX_AGE,
} as const;

function sign(expiresAt: string) {
  return createHmac("sha256", getJwtSecret())
    .update(`student-signup-terms:${expiresAt}`)
    .digest();
}

export function createSignupConsent() {
  const expiresAt = String(Date.now() + CONSENT_MAX_AGE * 1_000);
  return `${expiresAt}.${sign(expiresAt).toString("base64url")}`;
}

export function hasSignupConsent(token: string | undefined) {
  if (!token) return false;

  const [expiresAt, signature, extra] = token.split(".");
  if (!expiresAt || !signature || extra !== undefined || !/^\d+$/.test(expiresAt)) return false;
  if (Number(expiresAt) <= Date.now()) return false;

  const providedSignature = Buffer.from(signature, "base64url");
  const expectedSignature = sign(expiresAt);
  return providedSignature.length === expectedSignature.length &&
    timingSafeEqual(providedSignature, expectedSignature);
}

export function createLineSessionBinding(sessionToken: string, lineSubject: string) {
  return createHmac("sha256", getJwtSecret())
    .update("student-line-session:v1\0")
    .update(sessionToken)
    .update("\0")
    .update(lineSubject)
    .digest("base64url");
}

export function hasLineSessionBinding(
  binding: string | undefined,
  sessionToken: string,
  lineSubject: string,
) {
  if (!binding) return false;
  const expected = Buffer.from(createLineSessionBinding(sessionToken, lineSubject), "base64url");
  const provided = Buffer.from(binding, "base64url");
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}
