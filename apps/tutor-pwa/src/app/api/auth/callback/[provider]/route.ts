import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { identityCallbackErrorCode } from "@/components/auth/login-error";
import { signedClientIpHeaders } from "@/lib/clientIp";
import { LEARNING_URL } from "@/lib/service-urls";
import { retryTutorSignoutPage, revokeStorytimeSession, storytimeMarker } from "@tutor-advantage/shared-config/dist/storytimeSignout";

function consumeOAuthCookies(response: NextResponse) {
  response.cookies.delete("tutor_terms_oauth_state");
  response.cookies.delete("pkce_verifier");
  return response;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider } = await params;
  const url = new URL(request.url);
  // Cloud Run terminates TLS before the request reaches Next.js.
  const host = (request.headers.get("x-forwarded-host") || request.headers.get("host") || url.host)
    .split(",")[0].trim();
  const proto = (request.headers.get("x-forwarded-proto") || url.protocol.slice(0, -1))
    .split(",")[0].trim();
  const publicBase = new URL(process.env.NEXT_PUBLIC_BASE_URL || `${proto}://${host}`).origin;

  if (provider === "facebook") {
    return NextResponse.redirect(new URL("/?error=facebook_login_disabled", publicBase));
  }
  if (provider !== "google") {
    return NextResponse.redirect(new URL("/?error=identity_service_error", publicBase));
  }

  const cookieStore = await cookies();
  const storedState = cookieStore.get("tutor_terms_oauth_state")?.value;
  if (!storedState) {
    return NextResponse.redirect(new URL("/?error=terms_required", publicBase));
  }

  const state = url.searchParams.get("state");
  if (!state || state !== storedState) {
    console.warn("OAuth invalid_state", {
      provider,
      reason: !state ? "missing_state_param" : "state_mismatch",
      requestHost: request.headers.get("host"),
      forwardedHost: request.headers.get("x-forwarded-host"),
      publicBase,
      hasAnyCookie: cookieStore.getAll().length > 0,
      cookieNames: cookieStore.getAll().map((cookie) => cookie.name),
      referer: request.headers.get("referer"),
      userAgent: request.headers.get("user-agent"),
    });
    return NextResponse.redirect(new URL("/?error=invalid_state", publicBase));
  }

  const code = url.searchParams.get("code");
  if (!code) {
    return NextResponse.redirect(new URL("/?error=missing_code", publicBase));
  }

  const codeVerifier = cookieStore.get("pkce_verifier")?.value;
  if (!codeVerifier) {
    return NextResponse.redirect(new URL("/?error=invalid_state", publicBase));
  }

  // Sponsor comes from the invite cookie.
  const sponsorTutorId = cookieStore.get("tutor_invite_sponsor")?.value;
  try {
    const identityServiceUrl =
      process.env.IDENTITY_SERVICE_URL || "http://localhost:3001";

    const callbackBody: Record<string, string> = {
      provider,
      code,
      signupIntent: "tutor",
      redirectUri: `${publicBase}/api/auth/callback/google`,
      codeVerifier,
    };
    if (sponsorTutorId) callbackBody.sponsorTutorId = sponsorTutorId;

    const response = await fetch(`${identityServiceUrl}/v1/auth/callback`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...signedClientIpHeaders(request.headers) },
      body: JSON.stringify(callbackBody),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error("Identity Service Error:", errorData);
      return NextResponse.redirect(
        new URL(`/?error=${identityCallbackErrorCode(errorData)}`, publicBase)
      );
    }

    const data = await response.json();
    const sessionToken = data.sessionToken;
    if (typeof sessionToken !== "string" || !sessionToken) {
      return NextResponse.redirect(new URL("/?error=missing_session_token", publicBase));
    }
    if (data.user?.role !== "TUTOR") {
      return consumeOAuthCookies(NextResponse.redirect(new URL("/?error=not_tutor", publicBase)));
    }

    // Record the pre-OAuth acceptance for the authenticated account before
    // sending a Tutor session to the browser.
    const consent = await fetch(`${identityServiceUrl}/v1/users/me/consents`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionToken}` },
      body: JSON.stringify({ consentType: "TERMS_AND_PRIVACY" }),
    }).catch(() => null);
    if (!consent?.ok) {
      console.error("Tutor terms consent could not be saved", { status: consent?.status });
      return consumeOAuthCookies(NextResponse.redirect(new URL("/?error=consent_save_failed", publicBase)));
    }

    const previous = cookieStore.get("tutor_session")?.value;
    if (previous && previous !== sessionToken && cookieStore.get(storytimeMarker("tutor")) &&
        !await revokeStorytimeSession(previous, LEARNING_URL)) {
      const retry = retryTutorSignoutPage();
      return new NextResponse(retry.body, { headers: retry.headers });
    }

    // signedIn=1 lets the dashboard send a tutor with an admin-created class straight to its setup page.
    const dashboardUrl = new URL("/dashboard", publicBase);
    dashboardUrl.searchParams.set("signedIn", "1");
    if (data.roleUpgraded) dashboardUrl.searchParams.set("role_upgraded", "true");
    const redirect = NextResponse.redirect(dashboardUrl);

    redirect.cookies.set("tutor_session", sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60,
      path: "/",
    });
    redirect.cookies.delete("tutor_invite_sponsor");
    return consumeOAuthCookies(redirect);
  } catch (error) {
    console.error("OAuth Callback Handling Error:", error);
    return NextResponse.redirect(new URL("/?error=server_error", publicBase));
  }
}
