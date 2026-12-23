import { NextResponse } from "next/server";
import crypto from "crypto";

function publicOrigin(request: Request) {
  const url = new URL(request.url);
  // Cloud Run terminates TLS before the request reaches Next.js.
  const host = (request.headers.get("x-forwarded-host") || request.headers.get("host") || url.host)
    .split(",")[0].trim();
  const proto = (request.headers.get("x-forwarded-proto") || url.protocol.slice(0, -1))
    .split(",")[0].trim();
  return new URL(`${proto}://${host}`).origin;
}

function termsRequired(request: Request, baseUrl: string) {
  const entry = new URL("/?error=terms_required", baseUrl);
  const sponsor = new URL(request.url).searchParams.get("sponsor");
  if (sponsor) entry.searchParams.set("sponsor", sponsor);
  return NextResponse.redirect(entry, 303);
}

function unavailableProvider(provider: string) {
  return provider === "facebook"
    ? NextResponse.json({ error: "Facebook login is temporarily disabled" }, { status: 403 })
    : NextResponse.json({ error: "Unsupported provider" }, { status: 400 });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider } = await params;
  if (provider !== "google") return unavailableProvider(provider);
  return termsRequired(request, process.env.NEXT_PUBLIC_BASE_URL || publicOrigin(request));
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider } = await params;
  if (provider !== "google") return unavailableProvider(provider);

  const visibleOrigin = publicOrigin(request);
  const baseUrl = new URL(process.env.NEXT_PUBLIC_BASE_URL || visibleOrigin).origin;
  const origin = request.headers.get("origin");
  if (origin !== visibleOrigin && origin !== baseUrl) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const agreement = await request.formData().catch(() => null);
  const accepted = agreement?.getAll("acceptTerms");
  if (accepted?.length !== 1 || accepted[0] !== "yes") {
    return termsRequired(request, baseUrl);
  }

  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  if (!clientId) {
    return NextResponse.json({ error: "Google Client ID not configured" }, { status: 500 });
  }

  const csrfState = crypto.randomBytes(32).toString("hex");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  const googleAuthUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  googleAuthUrl.searchParams.set("client_id", clientId);
  googleAuthUrl.searchParams.set("redirect_uri", `${baseUrl}/api/auth/callback/google`);
  googleAuthUrl.searchParams.set("response_type", "code");
  googleAuthUrl.searchParams.set("scope", "openid email profile");
  googleAuthUrl.searchParams.set("prompt", "select_account");
  googleAuthUrl.searchParams.set("state", csrfState);
  googleAuthUrl.searchParams.set("code_challenge", codeChallenge);
  googleAuthUrl.searchParams.set("code_challenge_method", "S256");

  const response = NextResponse.redirect(googleAuthUrl, 303);
  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    maxAge: 60 * 10,
    path: "/",
  };
  // This state is created only after explicit acceptance. Legacy OAuth state
  // cookies cannot complete a pre-acceptance signup flow after deployment.
  response.cookies.set("tutor_terms_oauth_state", csrfState, cookieOptions);
  response.cookies.set("pkce_verifier", codeVerifier, cookieOptions);
  return response;
}
