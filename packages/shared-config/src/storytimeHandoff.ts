/** Server-only form handoff. Only the short-lived code crosses into the Storytime origin. */
import { randomBytes } from "node:crypto";
import { isSameOriginPost, trustedStorytimeUrl } from "./storytimeOrigins";
import { storytimeMarker } from "./storytimeSignout";

import { readBoundedText } from "./boundedBody";

// Launch has only a book-cycle UUID and short activity selections.
async function readLaunchForm(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/x-www-form-urlencoded") return 415;
  const body = await readBoundedText(request, 1024);
  return typeof body === "string" ? new URLSearchParams(body) : body;
}

const messages = {
  th: {
    title: "เปิด Storytime ไม่สำเร็จ", open: "เปิด Storytime", classes: "กลับไปหน้าคลาส",
    signIn: "กรุณาเข้าสู่ระบบ แล้วเปิดกิจกรรมนี้จากคลาสอีกครั้ง",
    choose: "กลับไปที่คลาสของคุณ แล้วเลือกกิจกรรมอีกครั้ง",
    unavailable: "ขณะนี้เชื่อมต่อ Storytime ไม่สำเร็จ กรุณาลองเปิดกิจกรรมจากคลาสอีกครั้งในภายหลัง",
  },
  en: {
    title: "Storytime could not open", open: "Open Storytime", classes: "Back to my classes",
    signIn: "Sign in, then open this activity again from your class.",
    choose: "Go back to your classes and select an activity again.",
    unavailable: "Storytime is temporarily unavailable. Try opening the activity from your class again later.",
  },
};

export async function storytimeHandoff(
  request: Request, token: string | undefined, learningUrl: string, role: "student" | "tutor" = "student",
) {
  const headers = { "Cache-Control": "no-store", "Referrer-Policy": "strict-origin", "X-Content-Type-Options": "nosniff" };

  if (!isSameOriginPost(request)) {
    return new Response("กรุณาเปิดกิจกรรมจากหน้าคลาส Tutor", { status: 403, headers });
  }
  const fields = await readLaunchForm(request);
  const locale = typeof fields !== "number" && fields.get("locale") === "en" ? "en" : "th";
  const copy = messages[locale];
  const nonce = randomBytes(16).toString("base64");
  function fail(status: number) {
    const detail = status === 401 ? copy.signIn : status >= 500 ? copy.unavailable : copy.choose;
    const classes = role === "tutor" ? "/dashboard/classes" : "/classes";
    return new Response(`<!doctype html><html lang="${locale}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${copy.title}</title>
<style nonce="${nonce}">
  body { margin: 0; background: #fffaf0; color: #3b1d0a; font: 1rem/1.6 system-ui, sans-serif; }
  main { max-width: 28rem; margin: 12vh auto; padding: 0 1.25rem; }
  h1 { font-size: 1.5rem; line-height: 1.3; }
  a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 1rem; border-radius: .75rem;
      background: #92400e; color: white; font-weight: 600; text-decoration: none; }
  a:focus-visible { outline: 3px solid #3b1d0a; outline-offset: 3px; }
</style>
</head><body><main><h1>${copy.title}</h1><p>${detail}</p><a href="${classes}">${copy.classes}</a></main></body></html>`, {
      status, headers: { ...headers, "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": `default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; style-src 'nonce-${nonce}'` },
    });
  }
  if (!token) return fail(401);
  if (typeof fields === "number") return fail(fields);
  const appUrl = trustedStorytimeUrl(process.env.STORYTIME_APP_ORIGIN ?? "", true);
  const service = trustedStorytimeUrl(learningUrl, false);
  if (!appUrl || !service) return fail(503);

  const cycle = String(fields.get("cycleId") ?? "");
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(cycle)) return fail(400);
  const requestedLocale = fields.get("locale");
  if (requestedLocale && requestedLocale !== "en" && requestedLocale !== "th") return fail(400);
  const day = fields.get("day");
  const part = fields.get("part");
  const target = { week: Number(fields.get("week")), locale, ...(day && { day: Number(day) }), ...(part && { part }) };
  let response: Response;
  try {
    response = await fetch(service.href.replace(/\/$/, "") + "/v1/book-cycles/" + cycle + "/storytime/launch", {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify(target),
    });
  } catch { return fail(503); }
  if (!response.ok) return fail(response.status);
  const code = (await response.json().catch(() => null))?.code;
  if (typeof code !== "string" || !/^[a-zA-Z0-9_-]{43}$/.test(code)) return fail(502);
  const action = appUrl.origin + "/api/tutor/launch" + (locale === "en" ? "?locale=en" : "");
  return new Response(`<!doctype html><html lang="${locale}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${copy.open}</title><form action="${action}" method="post"><input type="hidden" name="code" value="${code}"><button>${copy.open}</button></form><script nonce="${nonce}">document.forms[0].submit()</script></html>`, {
    headers: { ...headers, "Content-Type": "text/html; charset=utf-8",
      "Set-Cookie": `${storytimeMarker(role)}=1; Path=/api; Max-Age=14460; HttpOnly; SameSite=Lax${request.headers.get("origin")?.startsWith("https://") ? "; Secure" : ""}`,
      "Content-Security-Policy": `default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action ${appUrl.origin}; script-src 'nonce-${nonce}'` },
  });
}
