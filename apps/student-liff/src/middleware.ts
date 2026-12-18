import { NextResponse, NextRequest } from "next/server";
import { jwtVerify } from "jose/jwt/verify";
import { getJwtSecret } from "./lib/security";

const jwtSecret = () => new TextEncoder().encode(getJwtSecret());

const PRIVATE_ROUTES = [
  "/dashboard",
  "/classes",
  "/payment",
  "/profile",
  "/progress",
  "/student",
  "/chat",
  "/consent",
  "/guardian",
  "/enroll",
  "/study",
  "/lesson",
  "/voice-practice",
  "/support",
];

const LIFF_BOOTSTRAP_PARAMS = [
  "liff.state",
  "liff.referrer",
  "lineAppVersion",
  "access_token",
];

function withSecurityHeaders(response: NextResponse, request?: NextRequest) {
  const isDev = process.env.NODE_ENV === "development";

  // Temporary: skip CSP when ?debug_csp=off to diagnose LIFF init failures
  if (isDev && request?.nextUrl.searchParams.get("debug_csp") === "off") {
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    return response;
  }

  const scriptSrc = [
    "script-src 'self' 'unsafe-inline'",
    ...(isDev ? ["'unsafe-eval'"] : []),
    "https://static.line-scdn.net https://liffsdk.line-scdn.net https://*.line-scdn.net https://cdn.omise.co",
  ].join(" ");

  const connectSrc = [
    "connect-src 'self' https://api.line.me https://access.line.me https://liff.line.me https://liff-shortcut.line.me https://*.line-apps.com https://*.line.me https://liffsdk.line-scdn.net https://*.line-scdn.net https://vault.omise.co https://api.omise.co",
    ...(isDev
      ? [
          "http://localhost:3001 http://localhost:3002 ws://localhost:3001 ws://localhost:3002",
          "https://*.ngrok-free.app wss://*.ngrok-free.app https://*.ngrok-free.dev wss://*.ngrok-free.dev",
        ]
      : []),
  ].join(" ");

  const cspHeader = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' blob: data: https://profile.line-scdn.net https://*.line-scdn.net https://*.line.me https://api.dicebear.com https://lh3.googleusercontent.com https://*.googleusercontent.com https://storage.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    connectSrc,
    "frame-src 'self' https://liff.line.me https://*.line.me https://cdn.omise.co",
    "media-src 'self' blob: https://storage.googleapis.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self' https://*.line.me",
    "report-uri /api/debug/csp-report",
    "upgrade-insecure-requests",
  ].join("; ");

  response.headers.set("Content-Security-Policy", cspHeader);
  response.headers.set(
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains; preload"
  );
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    'camera=(), microphone=(self "https://liff.line.me"), geolocation=(), interest-cohort=()'
  );

  return response;
}

function isLiffBootstrapRequest(request: NextRequest) {
  return LIFF_BOOTSTRAP_PARAMS.some((param) =>
    request.nextUrl.searchParams.has(param)
  );
}

function isLineInAppBrowserRequest(request: NextRequest) {
  const userAgent = request.headers.get("user-agent")?.toLowerCase() ?? "";
  return userAgent.includes(" line/") || userAgent.includes("liff");
}

function createLoginRedirect(request: NextRequest) {
  const loginUrl = new URL("/login", request.url);
  const target = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  loginUrl.searchParams.set("redirect", target);
  return NextResponse.redirect(loginUrl);
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // localhost shares cookies across ports, so a tutor_session from the Tutor PWA
  // can otherwise win over student-session when the backend parses Cookie.
  // Student API proxies must authenticate explicitly as the student account.
  const isStudentServiceProxy = ["/api/learning/", "/api/identity/", "/api/finance/"]
    .some((prefix) => pathname.startsWith(prefix));
  if (isStudentServiceProxy) {
    const token = request.cookies.get("student-session")?.value;
    if (!token) {
      return withSecurityHeaders(
        NextResponse.json(
          { error: { code: "UNAUTHORIZED", message: "Student session required" } },
          { status: 401 },
        ),
        request,
      );
    }

    const headers = new Headers(request.headers);
    headers.set("Authorization", `Bearer ${token}`);
    // Do not forward other apps' session cookies to this service.
    headers.delete("cookie");
    return withSecurityHeaders(NextResponse.next({ request: { headers } }), request);
  }

  const isPrivateRoute = PRIVATE_ROUTES.some((route) =>
    pathname.startsWith(route)
  );

  if (isPrivateRoute) {
    const token = request.cookies.get("student-session")?.value;

    if (!token) {
      if (isLiffBootstrapRequest(request) || isLineInAppBrowserRequest(request)) {
        return withSecurityHeaders(NextResponse.next(), request);
      }

      return withSecurityHeaders(createLoginRedirect(request), request);
    }

    try {
      await jwtVerify(token, jwtSecret(), { algorithms: ["HS256"] });
    } catch {
      const response = createLoginRedirect(request);
      response.cookies.delete("student-session");
      return withSecurityHeaders(response, request);
    }
  }

  return withSecurityHeaders(NextResponse.next(), request);
}

export const config = {
  matcher: [
    "/api/learning/:path*",
    "/api/identity/:path*",
    "/api/finance/:path*",
    "/((?!api|_next/static|_next/image|favicon.ico|manifest.json).*)",
  ],
};
