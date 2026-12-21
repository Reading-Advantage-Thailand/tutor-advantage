import { getVolumeTokens } from "@tutor-advantage/design-tokens";
import { allowedLaunchOrigin, grantCookie, redeemLaunch, tutorClassUrl, tutorDestination, tutorEnabled } from "../../../../lib/tutor-access";
import { readTutorPost } from "../../../../lib/tutor-post";

const LIGHT_TOKENS = getVolumeTokens("storytime", "light");
const DARK_TOKENS = getVolumeTokens("storytime", "dark");

/** A failed single-use link must be opened again from Tutor. Only called for an allowed origin. */
function failedLaunch(status: 403 | 503, origin: string, locale: string | null, headers: Headers) {
  const en = locale === "en";
  const title = en ? "Couldn’t open Storytime" : "เปิด Storytime ไม่สำเร็จ";
  const message = status === 403
    ? (en ? "Return to your class and open the activity again." : "กลับไปที่คลาส แล้วเปิดกิจกรรมนี้อีกครั้ง")
    : (en ? "Storytime is temporarily unavailable. Open the activity from your class again in a moment." : "ตอนนี้เชื่อมต่อ Storytime ไม่ได้ กรุณากลับไปที่คลาสแล้วลองใหม่อีกสักครู่");
  let returnPath = "/";
  if (origin === process.env.STORYTIME_TUTOR_STUDENT_ORIGIN) returnPath = "/classes";
  if (origin === process.env.STORYTIME_TUTOR_TEACHER_ORIGIN) returnPath = "/dashboard/classes";
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  return new Response(`<!doctype html><html lang="${en ? "en" : "th"}"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
    <style>
      :root { color-scheme: light dark; }
      body { margin: 0; background: ${LIGHT_TOKENS["--surface-bg"]}; color: ${LIGHT_TOKENS["--text-primary"]}; font: 1.125rem/1.6 system-ui, sans-serif; }
      main { max-width: 32rem; margin: 12vh auto; padding: 0 1.25rem; }
      h1 { font-size: 1.6rem; line-height: 1.3; }
      a { display: inline-flex; min-height: 48px; align-items: center; padding: .6rem 1.2rem; border-radius: 1.125rem; background: ${LIGHT_TOKENS["--brand-solid"]}; color: ${LIGHT_TOKENS["--on-brand"]}; text-decoration: none; font-weight: 600; }
      @media (prefers-color-scheme: dark) {
        body { background: ${DARK_TOKENS["--surface-bg"]}; color: ${DARK_TOKENS["--text-primary"]}; }
        a { background: ${DARK_TOKENS["--brand-solid"]}; color: ${DARK_TOKENS["--on-brand"]}; }
      }
    </style>
    </head><body><main><h1>${title}</h1><p>${message}</p><a href="${origin}${returnPath}">${en ? "Return to Tutor" : "กลับไปยัง Tutor"}</a></main></body></html>`, { status, headers });
}

/** Exchanges a browser POST for a private host session at a server-selected week. */
export async function POST(request: Request): Promise<Response> {
  const headers = new Headers({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" });
  if (!tutorEnabled()) return new Response(null, { status: 404, headers });
  const origin = request.headers.get("origin");
  if (!origin || !allowedLaunchOrigin(origin)) return new Response(null, { status: 403, headers });
  // A shared device may already hold a different learner's grant. A trusted handoff replaces it.
  headers.set("Set-Cookie", grantCookie("", 0));
  const body = await readTutorPost(request, "application/x-www-form-urlencoded");
  if ("status" in body) return new Response(null, { status: body.status, headers });
  const form = new URLSearchParams(body.text);
  const codes = form.getAll("code");
  if (codes.length !== 1) return new Response(null, { status: 400, headers });
  const locale = new URL(request.url).searchParams.get("locale");
  try {
    const launch = await redeemLaunch(codes[0]);
    if (!launch) return failedLaunch(403, origin, locale, headers);
    tutorClassUrl(launch);
    const seconds = Math.min(14400, Math.floor((Date.parse(launch.expiresAt) - Date.now()) / 1000));
    if (seconds <= 0) return failedLaunch(403, origin, locale, headers);
    headers.set("Set-Cookie", grantCookie(launch.grant, seconds));
    headers.set("Location", tutorDestination(launch));
    return new Response(null, { status: 303, headers });
  } catch {
    return failedLaunch(503, origin, locale, headers);
  }
}
