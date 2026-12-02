import { NextRequest, NextResponse } from "next/server";
import {
  createSignupConsent,
  SIGNUP_CONSENT_COOKIE,
  signupConsentCookieOptions,
} from "../../../../lib/signupConsent";

export async function POST(request: NextRequest) {
  const isJson = request.headers.get("content-type")?.split(";")[0]?.trim() === "application/json";
  const body = isJson ? await request.json().catch(() => null) : null;
  if (body?.accepted !== true) {
    return NextResponse.json({ error: "Explicit terms acceptance is required" }, { status: 400 });
  }

  const response = NextResponse.json({ success: true });
  response.cookies.set(SIGNUP_CONSENT_COOKIE, createSignupConsent(), signupConsentCookieOptions);
  return response;
}
