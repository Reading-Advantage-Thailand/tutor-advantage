import { NextResponse } from "next/server";
import { LINE_SESSION_BINDING_COOKIE, signupConsentCookieOptions } from "../../../../lib/signupConsent";

export async function POST() {
  const response = NextResponse.json({ success: true });

  response.cookies.set("student-session", "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  response.cookies.set(LINE_SESSION_BINDING_COOKIE, "", { ...signupConsentCookieOptions, maxAge: 0 });

  response.cookies.set("liff-session", "", {
    path: "/",
    maxAge: 0,
  });

  return response;
}
